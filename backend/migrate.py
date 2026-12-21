"""Copy the previous local database in one transaction. Never modify the source."""

import argparse
import secrets
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from sqlalchemy import create_engine

from app.config import DATA, local_urls
from app.database import Database

TABLES = (
    "guests",
    "accounts",
    "devices",
    "access_tokens",
    "challenges",
    "auth_attempts",
    "garments",
    "model_calls",
    "unsent_calls",
    "libraries",
    "media",
    "recycle",
    "closures",
)


@contextmanager
def sandbox_postgres():
    url, _ = local_urls()
    name = "test_" + secrets.token_hex(10)
    engine = create_engine(url, hide_parameters=True)
    with engine.begin() as connection:
        connection.exec_driver_sql(f"CREATE SCHEMA {name}")
    try:
        yield url + "?options=-csearch_path%3D" + name
    finally:
        with engine.begin() as connection:
            connection.exec_driver_sql(f"DROP SCHEMA {name} CASCADE")
        engine.dispose()


def copy(source: Path, dest: Database):
    dest.initialize()
    with (
        closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as old,
        dest.connection() as new,
    ):
        old.execute("BEGIN")
        tables = {r[0] for r in old.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        if not {"accounts", "guests", "garments"}.issubset(tables):
            raise ValueError("Not an OOTD accounts database")
        dest.lock(new, "migration")
        for table in TABLES:
            if new.execute(f"SELECT 1 FROM {table} LIMIT 1").fetchone():
                raise ValueError("Destination already contains data. No changes made.")
        for table in TABLES:
            if table not in tables:
                continue
            cursor = old.execute(f"SELECT * FROM {table}")
            fields = [field[0] for field in cursor.description]
            if not all(name.isidentifier() for name in fields):
                raise ValueError("Unexpected schema")
            if table == "media" and old.execute("SELECT 1 FROM media LIMIT 1").fetchone():
                raise ValueError(
                    "Copy of a media-enabled SQLite database needs its own media transfer"
                )
            rows = cursor.fetchall()
            new.executemany(
                f"INSERT INTO {table} ({','.join(fields)}) VALUES ({','.join('?' for _ in fields)})",
                rows,
            )
            actual = [
                tuple(row.values())
                for row in new.execute(f"SELECT {','.join(fields)} FROM {table}")
            ]
            if sorted(actual, key=repr) != sorted(rows, key=repr):
                raise RuntimeError(f"Verification failed: {table}")
            print(table, len(rows), "verified")
        new.execute(
            "SELECT setval(pg_get_serial_sequence('garments','seq'),COALESCE(MAX(seq),1),COUNT(*)>0) FROM garments"
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--activate", action="store_true")
    args = parser.parse_args()
    source = DATA / "ootd.sqlite3"
    if args.activate:
        db = Database(local_urls()[0])
        if source.exists():
            copy(source, db)
        else:
            db.initialize()
        (DATA / "postgres.enabled").touch()
        print("PostgreSQL selected. Original SQLite retained.")
    else:
        with sandbox_postgres() as url:
            copy(source, Database(url))
            print("Dry run passed.")
