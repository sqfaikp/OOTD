"""Serve the Expo web build and model APIs together on this computer only."""

import argparse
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
    for name in ("DEEPSEEK_API_KEY", "ARK_API_KEY", "OOTD_IMPORT_PHONE"):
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
        db = Path(os.environ.get("OOTD_DB", ROOT / "data" / "ootd.sqlite3"))
        app = serve_web(
            create_app(
                db,
                providers=providers,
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
