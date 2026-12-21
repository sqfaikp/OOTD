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


LIBRARY = """
CREATE TABLE IF NOT EXISTS libraries (
    owner TEXT PRIMARY KEY REFERENCES accounts(owner) ON DELETE CASCADE,
    revision BIGINT NOT NULL,
    document TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS media (
    owner TEXT NOT NULL REFERENCES accounts(owner) ON DELETE CASCADE,
    id TEXT NOT NULL,
    created BIGINT NOT NULL,
    PRIMARY KEY (owner,id)
);
CREATE TABLE IF NOT EXISTS recycle (
    owner TEXT NOT NULL REFERENCES accounts(owner) ON DELETE CASCADE,
    id TEXT NOT NULL,
    kind TEXT NOT NULL,
    label TEXT NOT NULL,
    document TEXT NOT NULL,
    expires BIGINT NOT NULL,
    PRIMARY KEY(owner,id)
);
CREATE INDEX IF NOT EXISTS recycle_expiry ON recycle(expires);
CREATE TABLE IF NOT EXISTS closures (
    owner TEXT PRIMARY KEY REFERENCES accounts(owner) ON DELETE CASCADE,
    expires BIGINT NOT NULL
);
"""
