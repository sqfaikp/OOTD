import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"


def local_urls():
    passwords = dict(
        line.split("=", 1) for line in (DATA / ".env").read_text().splitlines() if "=" in line
    )
    return (
        f"postgresql+psycopg://ootd:{passwords['OOTD_PASSWORD']}@127.0.0.1:55439/ootd",
        f"redis://:{passwords['OOTD_REDIS_PASSWORD']}@127.0.0.1:56389/0",
    )


def database_target() -> str | Path:
    if url := os.getenv("OOTD_DATABASE_URL"):
        return url
    if path := os.getenv("OOTD_DB"):
        return Path(path)
    if (DATA / "postgres.enabled").is_file():
        return local_urls()[0]
    return DATA / "ootd.sqlite3"


def redis_target():
    if url := os.getenv("OOTD_REDIS_URL"):
        return url
    if (DATA / "postgres.enabled").is_file() and not os.getenv("OOTD_DATABASE_URL"):
        return local_urls()[1]
