"""Serve the Expo web build and model APIs together on this computer only."""

import argparse
import hashlib
import json
import os
import socket
import subprocess
import threading
import webbrowser
from http.client import HTTPConnection, HTTPException
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

from app.config import DATA, database_target, redis_target
from app.main import ROOT, create_app
from app.providers import DEEPSEEK_HOST, SEEDREAM_HOST, NotSent, Providers, connect

MOBILE = ROOT.parent / "mobile"
DIST = MOBILE / "dist-ai"
HOST = "127.0.0.1"
PORT = 8189
ORIGIN = f"http://{HOST}:{PORT}"


def export_web(endpoint: str, directory: Path):
    env = {
        **os.environ,
        "EXPO_PUBLIC_API_URL": endpoint,
        "EXPO_OFFLINE": "1",
        "EXPO_NO_TELEMETRY": "1",
        "EXPO_NO_DOTENV": "1",
        "CI": "1",
    }
    for name in (
        "DEEPSEEK_API_KEY",
        "ARK_API_KEY",
        "OOTD_IMPORT_PHONE",
        "OOTD_DATABASE_URL",
        "OOTD_REDIS_URL",
    ):
        env.pop(name, None)
    subprocess.run(
        [
            "node",
            "node_modules/expo/bin/cli",
            "export",
            "--platform",
            "web",
            "--output-dir",
            str(directory),
            "--max-workers",
            "2",
        ],
        env=env,
        cwd=MOBILE,
        check=True,
    )


def serve_web(api: FastAPI, directory: Path, origin: str):
    @api.middleware("http")
    async def local_only(request: Request, call_next):
        if (
            request.headers.get("host") != origin.removeprefix("http://")
            or request.headers.get("origin", origin) != origin
        ):
            return Response(status_code=403)
        response = await call_next(request)
        response.headers["X-Frame-Options"] = "DENY"
        return response

    @api.get("/_ootd_mobile", include_in_schema=False)
    def marker():
        return Response("ootd-mobile-ai")

    @api.get("/", include_in_schema=False)
    @api.get("/wardrobe", include_in_schema=False)
    @api.get("/profile", include_in_schema=False)
    def index():
        return FileResponse(directory / "index.html", headers={"Cache-Control": "no-store"})

    # Cache only the public shell, never API responses, user media or test artifacts.
    files = sorted(
        "/" + file.relative_to(directory).as_posix()
        for folder in ("_expo", "assets")
        for file in (directory / folder).rglob("*")
        if file.is_file()
    )
    manifest = json.dumps(["/", *files])
    build = hashlib.sha256(manifest.encode()).hexdigest()[:16]

    @api.get("/offline.js", include_in_schema=False)
    def offline():
        source = Path(__file__).with_name("offline.js").read_text(encoding="utf8")
        return Response(
            f"const cacheName='ootd-shell-{build}', files={manifest};\n" + source,
            media_type="application/javascript",
            headers={"Cache-Control": "no-cache"},
        )

    api.mount("/", StaticFiles(directory=directory))
    return api


def running():
    conn = HTTPConnection(HOST, PORT, timeout=1)
    try:
        conn.request("GET", "/_ootd_mobile")
        response = conn.getresponse()
        return response.status == 200 and response.read(32) == b"ootd-mobile-ai"
    except (OSError, HTTPException):
        return False
    finally:
        conn.close()


def open_when_ready():
    for _ in range(60):
        if running():
            webbrowser.open(ORIGIN)
            return
        threading.Event().wait(0.25)


def ensure_local_storage():
    if (
        not (DATA / "postgres.enabled").exists()
        or os.getenv("OOTD_DATABASE_URL")
        or os.getenv("OOTD_DB")
    ):
        return
    try:
        with socket.create_connection(("127.0.0.1", 55439), timeout=1):
            return
    except OSError:
        print("Waiting for local OOTD storage...", flush=True)
    if (
        os.name == "nt"
        and subprocess.run(
            ["docker", "info"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        ).returncode
    ):
        subprocess.run(["docker", "desktop", "start"], check=True)
    subprocess.run(
        ["docker", "compose", "--env-file", "data/.env", "up", "-d", "--wait"], cwd=ROOT, check=True
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--rules", action="store_true", help="Local rules without AI credentials")
    args = parser.parse_args()
    if running():
        print(f"OOTD AI is already running at {ORIGIN}")
        if not args.no_browser:
            webbrowser.open(ORIGIN)
        return
    ensure_local_storage()
    # Opt in only for this launcher process. Respect an explicit server-side opt-out.
    os.environ.setdefault("OOTD_ENABLE_AI", "1")
    providers = Providers() if args.rules else Providers.environment()
    if not args.rules and not providers.seedream:
        raise SystemExit("Seedream unavailable. Check ARK_API_KEY and OOTD_ENABLE_AI.")
    # Check the launcher's own network context without transmitting keys, photos or prompts.
    for host in (SEEDREAM_HOST, DEEPSEEK_HOST):
        if args.rules:
            break
        if host == DEEPSEEK_HOST and not providers.deepseek:
            continue
        try:
            connect(host, 8).close()
            print(f"TLS OK: {host}", flush=True)
        except NotSent as exc:
            if exc.code == "network_denied":
                raise SystemExit(
                    "Network access denied. Run the OOTD AI launcher from Windows."
                ) from None
            print(f"Warning: cannot currently reach {host}. Check network and TLS.", flush=True)
    with socket.socket() as sock:
        sock.bind((HOST, PORT))
        export_web(ORIGIN, DIST)
        db = database_target()
        app = serve_web(
            create_app(
                db,
                providers=providers,
                redis_url=redis_target(),
                mock_sms=os.environ.get("OOTD_ENV", "development") == "development",
                import_phone=os.environ.get("OOTD_IMPORT_PHONE"),
            ),
            DIST,
            ORIGIN,
        )
        print(f"OOTD AI: {ORIGIN}  |  Ctrl+C to stop", flush=True)
        if not args.no_browser:
            threading.Thread(target=open_when_ready, daemon=True).start()
        uvicorn.Server(uvicorn.Config(app, proxy_headers=False)).run(sockets=[sock])


if __name__ == "__main__":
    main()
