"""Exercise the exported mobile web UI against an isolated real FastAPI instance."""

import argparse
import os
import socket
import subprocess
import tempfile
import threading
from contextlib import nullcontext
from pathlib import Path

import uvicorn

from app.accounts import hasher
from app.database import Database, digest
from app.main import create_app
from app.providers import Providers
from launch_ai import export_web, serve_web
from migrate import sandbox_postgres
from tests.fakes import simulated

MOBILE = Path(__file__).resolve().parents[1] / "mobile"


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mock-ai", action="store_true")
    parser.add_argument("--postgres", action="store_true")
    args = parser.parse_args()
    mock = args.mock_ai
    services, calls = simulated() if mock else (Providers(), [])
    with (
        tempfile.TemporaryDirectory() as folder,
        socket.socket() as sock,
        sandbox_postgres() if args.postgres else nullcontext() as pg,
    ):
        sock.bind(("127.0.0.1", 0))
        endpoint = f"http://127.0.0.1:{sock.getsockname()[1]}"
        db = pg or Path(folder) / "test.sqlite3"
        directory = MOBILE / "dist-api"
        export_web(endpoint, directory)
        if not mock:
            storage = Database(db)
            storage.initialize()
            with storage.connection() as conn:
                for number in ("13900000243", "13900000244"):
                    user = digest(number)
                    conn.execute("INSERT INTO guests(digest) VALUES(?)", (user,))
                    conn.execute(
                        "INSERT INTO accounts(owner,phone,password_hash,nickname,development) VALUES(?,?,?,?,1)",
                        (user, number, hasher.hash("Unused123"), "测试用户"),
                    )
                old = digest("legacy-" + "x" * 36)
                conn.execute("INSERT INTO guests(digest) VALUES(?)", (old,))
                conn.execute(
                    "INSERT INTO garments(owner,id,name,category) VALUES(?,'item-old','旧版白衬衫','top')",
                    (old,),
                )
        api = serve_web(
            create_app(
                db,
                providers=services,
                mock_sms=True,
                import_phone="13900000241",
                media_dir=Path(folder) / "media",
            ),
            directory,
            endpoint,
        )
        server = uvicorn.Server(uvicorn.Config(api, log_level="warning"))
        env = {
            **os.environ,
            "EXPO_PUBLIC_API_URL": endpoint,
            "EXPO_NO_TELEMETRY": "1",
            "EXPO_OFFLINE": "1",
            "CI": "1",
        }
        env.pop("DEEPSEEK_API_KEY", None)
        env.pop("ARK_API_KEY", None)
        env.pop("OOTD_IMPORT_PHONE", None)
        worker = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        worker.start()
        try:
            if not mock:
                subprocess.run(["node", "tests/accounts.mjs"], env=env, cwd=MOBILE, check=True)
            subprocess.run(
                ["node", "tests/smoke.mjs", *(["--mock-ai"] if mock else [])],
                env=env,
                cwd=MOBILE,
                check=True,
            )
            if mock:
                assert calls == [
                    "identify",
                    "plan",
                    "render",
                    "ask",
                    "ask",
                    "render",
                    "plan",
                    "render",
                    "identify",
                    "render",
                    "render",
                    "search",
                    "identify",
                    "identify",
                    "identify",
                ], calls
                print("Verified mock calls:", calls)
        finally:
            server.should_exit = True
            worker.join(timeout=10)


if __name__ == "__main__":
    run()
