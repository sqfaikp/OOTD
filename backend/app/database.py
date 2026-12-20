import hashlib
import sqlite3
from contextlib import closing, contextmanager
from pathlib import Path

from .models import Garment, GarmentFields

SCHEMA = """
CREATE TABLE IF NOT EXISTS guests (
    digest TEXT PRIMARY KEY,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
-- Keep the original ownership keys so existing libraries need no destructive migration.
CREATE TABLE IF NOT EXISTS accounts (
    owner TEXT PRIMARY KEY REFERENCES guests(digest),
    phone TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    nickname TEXT NOT NULL,
    avatar TEXT,
    development INTEGER NOT NULL,
    imported_from TEXT UNIQUE
);
CREATE TABLE IF NOT EXISTS devices (
    refresh TEXT PRIMARY KEY,
    owner TEXT NOT NULL REFERENCES accounts(owner) ON DELETE CASCADE,
    expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS devices_owner ON devices(owner);
CREATE TABLE IF NOT EXISTS access_tokens (
    token TEXT PRIMARY KEY,
    device TEXT NOT NULL REFERENCES devices(refresh) ON DELETE CASCADE,
    expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS access_device ON access_tokens(device);
CREATE TABLE IF NOT EXISTS challenges (
    phone TEXT PRIMARY KEY,
    purpose TEXT NOT NULL,
    secret TEXT NOT NULL,
    attempts INTEGER NOT NULL,
    expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS auth_attempts (
    bucket TEXT NOT NULL,
    stamp INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_times ON auth_attempts(bucket,stamp);
CREATE TABLE IF NOT EXISTS garments (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    owner TEXT NOT NULL REFERENCES guests(digest) ON DELETE CASCADE,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('top','outerwear','bottom','footwear')),
    UNIQUE(owner,id)
);
CREATE TABLE IF NOT EXISTS model_calls (
    owner TEXT NOT NULL REFERENCES guests(digest) ON DELETE CASCADE,
    request_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    day TEXT NOT NULL DEFAULT (date('now')),
    PRIMARY KEY(owner, request_id)
);
CREATE TABLE IF NOT EXISTS unsent_calls (
    owner TEXT NOT NULL REFERENCES guests(digest) ON DELETE CASCADE,
    request_id TEXT NOT NULL,
    provider TEXT NOT NULL,
    day TEXT NOT NULL,
    released_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
"""


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


class Database:
    def __init__(self, path: Path):
        self.path = path

    @contextmanager
    def connection(self):
        with closing(sqlite3.connect(self.path, timeout=5)) as db:
            db.row_factory = sqlite3.Row
            db.execute("PRAGMA foreign_keys=ON")
            with db:
                yield db

    def initialize(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.connection() as db:
            db.executescript(SCHEMA)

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
