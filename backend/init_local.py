"""Generate project-local connection secrets without printing them."""

import secrets

from app.config import DATA

if __name__ == "__main__":
    DATA.mkdir(parents=True, exist_ok=True)
    path = DATA / ".env"
    if not path.exists():
        with path.open("x", encoding="ascii") as out:
            for name in ("OOTD_PASSWORD", "OOTD_REDIS_PASSWORD"):
                print(name + "=" + secrets.token_urlsafe(32), file=out)
    print("Local configuration ready.")
