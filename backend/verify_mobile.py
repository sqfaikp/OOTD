"""Exercise the exported mobile web UI against an isolated real FastAPI instance."""

import argparse
import os
import socket
import subprocess
import tempfile
import threading
from pathlib import Path

import uvicorn

from app.main import create_app
from app.providers import Providers
from launch_ai import export_web, serve_web
from tests.fakes import simulated

MOBILE = Path(__file__).resolve().parents[1] / "mobile"


def run():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mock-ai", action="store_true")
    mock = parser.parse_args().mock_ai
    services, calls = simulated() if mock else (Providers(), [])
    with tempfile.TemporaryDirectory() as folder, socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        endpoint = f"http://127.0.0.1:{sock.getsockname()[1]}"
        db = Path(folder) / "test.sqlite3"
        directory = MOBILE / "dist-api"
        export_web(endpoint, directory)
        api = serve_web(create_app(db, providers=services), directory, endpoint)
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
        worker = threading.Thread(target=server.run, kwargs={"sockets": [sock]}, daemon=True)
        worker.start()
        try:
            subprocess.run(
                ["node", "tests/smoke.mjs", "--backend", *(["--mock-ai"] if mock else [])],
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
                    "render",
                    "render",
                    "search",
                ], calls
                print("Verified mock calls:", calls)
        finally:
            server.should_exit = True
            worker.join(timeout=10)


if __name__ == "__main__":
    run()
