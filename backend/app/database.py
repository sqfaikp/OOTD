import hashlib
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine

from .config import ROOT
from .models import Garment, GarmentFields
from .schema_v1 import LIBRARY, SCHEMA


class PostgresConnection:
    """Use the same parameterized statements on SQLite and SQLAlchemy/psycopg."""

    def __init__(self, conn):
        self.conn = conn

    def execute(self, sql, bind=()):
        result = self.conn.exec_driver_sql(sql.replace("?", "%s"), tuple(bind))
        return result.mappings() if result.returns_rows else result

    def executemany(self, sql, rows):
        if rows:
            self.conn.exec_driver_sql(sql.replace("?", "%s"), rows)


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Database:
    def __init__(self, path: Path | str):
        self.engine = (
            create_engine(path, pool_pre_ping=True, hide_parameters=True)
            if isinstance(path, str)
            else None
        )
        self.path = path
        self.media = (
            (ROOT / "data" / "media") if self.engine else path.parent / (path.name + ".media")
        )

    def lock(self, conn, key="authentication"):
        if self.engine:
            conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", (key,))
        else:
            conn.execute("BEGIN IMMEDIATE")

    @contextmanager
    def connection(self):
        if self.engine:
            with self.engine.begin() as conn:
                yield PostgresConnection(conn)
            return
        with closing(sqlite3.connect(self.path, timeout=5)) as db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            with db:
                yield db

    def initialize(self):
        if self.engine:
            cfg = Config()
            cfg.set_main_option("script_location", str(ROOT / "db_migrations"))
            with self.engine.begin() as conn:
                cfg.attributes["connection"] = conn
                command.upgrade(cfg, "head")
            return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.executescript(SCHEMA + LIBRARY)

    def reserve(self, owner: str, request_id: str, provider: str) -> bool:
        """Allow every new request, atomically deduplicating concurrent submissions."""
        with self.connection() as db:
            inserted = db.execute(
                """INSERT INTO model_calls(owner,request_id,provider) VALUES(?,?,?)
                   ON CONFLICT(owner,request_id) DO NOTHING""",
                (owner, request_id, provider),
            )
            return inserted.rowcount == 1

    def release_unsent(self, owner: str, request_id: str):
        with self.connection() as db:
            db.execute(
                """INSERT INTO unsent_calls(owner,request_id,provider,day)
                   SELECT owner,request_id,provider,day FROM model_calls
                   WHERE owner=? AND request_id=?""",
                (owner, request_id),
            )
            db.execute(
                "DELETE FROM model_calls WHERE owner=? AND request_id=?", (owner, request_id)
            )

    def list_items(self, owner: str) -> list[Garment]:
        with self.connection() as db:
            rows = db.execute(
                "SELECT id,name,category FROM garments WHERE owner=? ORDER BY seq DESC", (owner,)
            )
            return [Garment(**row) for row in rows]

    def get(self, owner: str, key: str) -> Garment | None:
        with self.connection() as db:
            row = db.execute(
                "SELECT id,name,category FROM garments WHERE owner=? AND id=?", (owner, key)
            ).fetchone()
            return Garment(**row) if row else None

    def create(self, owner: str, item: Garment) -> bool:
        with self.connection() as db:
            return (
                db.execute(
                    "INSERT INTO garments(owner,id,name,category) VALUES(?,?,?,?) ON CONFLICT(owner,id) DO NOTHING",
                    (owner, item.id, item.name, item.category),
                ).rowcount
                == 1
            )

    def edit(self, owner: str, key: str, item: GarmentFields) -> bool:
        with self.connection() as db:
            return (
                db.execute(
                    "UPDATE garments SET name=?,category=? WHERE owner=? AND id=?",
                    (item.name, item.category, owner, key),
                ).rowcount
                == 1
            )

    def remove(self, owner: str, key: str) -> bool:
        with self.connection() as db:
            return (
                db.execute("DELETE FROM garments WHERE owner=? AND id=?", (owner, key)).rowcount
                == 1
            )
