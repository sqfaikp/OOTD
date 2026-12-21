"""Opt-in, temporary rules-only preview for one phone on a trusted home LAN."""

import argparse
import ipaddress
import secrets
import socket
import string
import tempfile
from pathlib import Path

import uvicorn
from fastapi import Request, Response

from app.accounts import hasher
from app.database import Database
from app.main import create_app
from app.styling import SAMPLES

PORT = 8190
TEST_PHONE = "13900000015"
NETWORKS = tuple(ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))


def lan_address(value):
    addr = ipaddress.IPv4Address(value)
    if not any(addr in network for network in NETWORKS):
        raise ValueError("请使用家庭 Wi-Fi 的内网 IPv4 地址。")
    return str(addr)


def local_address(phone):
    # Select the interface Windows would use for this phone, without sending a packet.
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as sock:
        sock.connect((phone, PORT))
        return lan_address(sock.getsockname()[0])


def preview(folder: Path, host: str, phone: str):
    host, phone = lan_address(host), lan_address(phone)
    if host == phone:
        raise ValueError("请填写 iPhone 的 IP 地址，不能使用电脑地址。")
    path = folder / "preview.sqlite3"
    if path.exists():
        raise FileExistsError("测试必须使用新的临时目录。")
    db = Database(path)
    db.initialize()
    owner = secrets.token_hex(24)
    alphabet = string.ascii_letters + string.digits
    password = "T7" + "".join(secrets.choice(alphabet) for _ in range(12))
    with db.connection() as conn:
        conn.execute("INSERT INTO guests(digest) VALUES(?)", (owner,))
        conn.execute(
            "INSERT INTO accounts(owner,phone,password_hash,nickname,development) VALUES(?,?,?,?,0)",
            (owner, TEST_PHONE, hasher.hash(password), "iPhone 临时测试"),
        )
        conn.executemany(
            "INSERT INTO garments(owner,id,name,category) VALUES(?,?,?,?)",
            [(owner, item.id, item.name, item.category) for item in reversed(SAMPLES)],
        )
    # Never inherit the configured database, providers, SMS mode or import settings.
    api = create_app(path)

    @api.middleware("http")
    async def only_phone(request: Request, call_next):
        if (
            not request.client
            or request.client.host != phone
            or request.headers.get("host") != f"{host}:{PORT}"
            or "origin" in request.headers
            or not request.url.path.startswith("/v1/")
        ):
            return Response(status_code=403)
        if request.url.path.startswith("/v1/auth/") and request.url.path not in {
            "/v1/auth/login",
            "/v1/auth/refresh",
            "/v1/auth/logout",
            "/v1/auth/account",
        }:
            return Response("注册、短信和账号安全操作仅在常规环境可用。", status_code=403)
        return await call_next(request)

    return api, password


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phone-ip", help="iPhone Wi-Fi IPv4 address")
    args = parser.parse_args()
    print("仅限可信家庭网络。此入口为明文 HTTP，请只使用测试资料和样图。")
    try:
        phone = lan_address(args.phone_ip or input("请输入 iPhone Wi-Fi 的 IPv4 地址 > ").strip())
        host = local_address(phone)
        with tempfile.TemporaryDirectory(prefix="ootd-iphone-") as folder:
            api, password = preview(Path(folder), host, phone)
            print(f"Mac 上在 mobile 目录执行  npm run iphone -- {host}")
            print(f"临时测试手机号 {TEST_PHONE}    临时密码 {password}", flush=True)
            print("只允许指定手机连接。按 Ctrl+C 停止并清除本次服务端测试数据。")
            uvicorn.run(api, host=host, port=PORT, proxy_headers=False, access_log=False)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))


if __name__ == "__main__":
    main()
