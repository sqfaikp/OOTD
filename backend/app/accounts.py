"""Phone sign-in. Codes are exposed only on an explicitly local development server."""

import base64
import io
import secrets
import time
from typing import Annotated, Literal

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from PIL import Image
from pydantic import BaseModel, ConfigDict, Field, field_validator
from redis import Redis, RedisError

from .database import Database, digest
from .styling import SAMPLES

hasher = PasswordHasher()
dummy = hasher.hash(secrets.token_urlsafe())
bearer = HTTPBearer(auto_error=False)
ACCESS_SECONDS = 900
DEVICE_SECONDS = 90 * 86400
PHONE = Annotated[str, Field(pattern=r"^1[3-9][0-9]{9}$")]
PASSWORD = Annotated[str, Field(pattern=r"^[A-Za-z0-9]{9,15}$")]


class Form(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Send(Form):
    phone: PHONE
    purpose: Literal["login", "reset"]


class Check(Send):
    code: str = Field(pattern=r"^[0-9]{6}$")


class Login(Form):
    phone: PHONE
    password: str = Field(min_length=1, max_length=128)


class Password(Form):
    password: PASSWORD

    @field_validator("password")
    @classmethod
    def mixed(cls, value: str) -> str:
        if value.isalpha() or value.isdigit():
            raise ValueError("letters and digits required")
        return value


class Complete(Password):
    phone: PHONE
    ticket: str = Field(min_length=32, max_length=100)
    action: Literal["register", "reset"]
    includeSamples: bool = False


class Change(Password):
    current: str = Field(min_length=1, max_length=128)


class Device(Form):
    refresh: str | None = Field(default=None, min_length=32, max_length=100)


class Personal(Form):
    nickname: str = Field(min_length=1, max_length=24)
    avatar: str | None = Field(default=None, max_length=400000)


class Import(Form):
    legacy: str = Field(min_length=32, max_length=100)


def avatar(value: str | None) -> str | None:
    if not value:
        return None
    prefix = "data:image/jpeg;base64,"
    try:
        if not value.startswith(prefix):
            raise ValueError
        raw = base64.b64decode(value[len(prefix) :], validate=True)
        with Image.open(io.BytesIO(raw), formats=["JPEG"]) as source:
            if max(source.size) > 1024:
                raise ValueError
            source.thumbnail((320, 320))
            output = io.BytesIO()
            source.convert("RGB").save(output, format="JPEG", quality=85)
            return prefix + base64.b64encode(output.getvalue()).decode()
    except (ValueError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "请重新选择一张头像。") from exc


def now():
    return int(time.time())


def password_matches(encoded, supplied):
    try:
        return hasher.verify(encoded, supplied)
    except VerifyMismatchError:
        return False


def access_owner(db, development, allow_closing=False):
    def owner(auth: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> str:
        if auth:
            with db.connection() as conn:
                row = conn.execute(
                    """SELECT d.owner FROM access_tokens t JOIN devices d ON t.device=d.refresh
                    JOIN accounts a ON a.owner=d.owner
                    WHERE t.token=? AND t.expires>? AND d.expires>? AND a.development=?""",
                    (digest(auth.credentials), now(), now(), int(development)),
                ).fetchone()
                if row:
                    closing = conn.execute(
                        "SELECT expires FROM closures WHERE owner=?", (row["owner"],)
                    ).fetchone()
                    if closing and (not allow_closing or closing["expires"] <= now()):
                        raise HTTPException(401, "账号正在注销。")
                    return row["owner"]
        raise HTTPException(401, "登录已失效，请重新登录。")

    return owner


def throttle(conn, bucket, seconds, maximum):
    hits = conn.execute(
        "SELECT COUNT(*) AS hits FROM auth_attempts WHERE bucket=? AND stamp>?",
        (bucket, now() - seconds),
    ).fetchone()["hits"]
    if hits >= maximum:
        raise HTTPException(429, "操作频繁，请稍后再试。")
    conn.execute("INSERT INTO auth_attempts VALUES(?,?)", (bucket, now()))


class CloseAccount(Form):
    password: str = Field(min_length=1, max_length=128)


def accounts(db: Database, owner, development: bool, import_phone: str | None, redis_url=None):
    development = int(development)
    api = APIRouter(prefix="/v1/auth")
    Owner = Annotated[str, Depends(owner)]
    Pending = Annotated[str, Depends(access_owner(db, development, True))]
    cache = (
        Redis.from_url(redis_url, socket_timeout=1, socket_connect_timeout=1) if redis_url else None
    )

    def public(row):
        phone = row["phone"]
        return {
            "id": row["owner"],
            "phone": phone[:3] + "****" + phone[-4:],
            "nickname": row["nickname"],
            "avatar": row["avatar"],
            "canImport": bool(development and phone == import_phone),
        }

    def web(request):
        return request.headers.get("x-ootd-client") == "web"

    def cookie_name(request):
        # Cookies for two development servers on the same host otherwise collide.
        return f"ootd_device_{request.url.port or 'default'}"

    def issue(conn, user, request, response, existing=None):
        closing = conn.execute("SELECT expires FROM closures WHERE owner=?", (user,)).fetchone()
        if closing and closing["expires"] <= now():
            raise HTTPException(401, "账号已到注销时间。")
        access = secrets.token_urlsafe(32)
        key = existing or secrets.token_urlsafe(32)
        conn.execute("DELETE FROM devices WHERE expires<=?", (now(),))
        conn.execute("DELETE FROM access_tokens WHERE expires<=?", (now(),))
        conn.execute(
            """INSERT INTO devices VALUES(?,?,?)
            ON CONFLICT(refresh) DO UPDATE SET expires=excluded.expires""",
            (digest(key), user, now() + DEVICE_SECONDS),
        )
        conn.execute(
            "INSERT INTO access_tokens VALUES(?,?,?)",
            (digest(access), digest(key), now() + ACCESS_SECONDS),
        )
        row = conn.execute("SELECT * FROM accounts WHERE owner=?", (user,)).fetchone()
        data = {"access": access, "account": public(row)}
        if closing:
            data["account"]["deleteAt"] = closing["expires"]
        if web(request):
            response.set_cookie(
                cookie_name(request),
                key,
                max_age=DEVICE_SECONDS,
                httponly=True,
                secure=request.url.scheme == "https",
                samesite="strict",
                path="/v1/auth",
            )
        else:
            data["refresh"] = key
        return data

    def device_key(payload, request):
        return request.cookies.get(cookie_name(request)) if web(request) else payload.refresh

    @api.post("/code")
    def send(payload: Send, request: Request):
        if not development:
            raise HTTPException(503, "短信服务尚未配置。")
        phone = payload.phone
        # A short Redis gate absorbs bursts. SQL counts remain authoritative across restarts.
        if cache:
            try:
                if not cache.set("ootd:sms:" + digest(phone), 1, nx=True, ex=60):
                    raise HTTPException(429, "请在 60 秒后再获取验证码。")
            except RedisError:
                pass
        code = f"{secrets.randbelow(1000000):06d}"
        with db.connection() as conn:
            db.lock(conn)
            conn.execute("DELETE FROM auth_attempts WHERE stamp<=?", (now() - 86400,))
            conn.execute("DELETE FROM challenges WHERE expires<=?", (now(),))
            throttle(conn, "sms:" + phone, 60, 1)
            throttle(conn, "day:" + phone, 86400, 10)
            throttle(conn, "sms-ip:" + request.client.host, 3600, 60)
            conn.execute(
                """INSERT INTO challenges VALUES(?,?,?,?,?) ON CONFLICT(phone) DO UPDATE SET purpose=excluded.purpose,secret=excluded.secret,attempts=excluded.attempts,expires=excluded.expires""",
                (phone, payload.purpose, digest(code), 5, now() + 300),
            )
        return {"mockCode": code, "retryAfter": 60}

    @api.post("/verify")
    def verify(payload: Check, request: Request, response: Response):
        if not development:
            raise HTTPException(503, "短信服务尚未配置。")
        phone = payload.phone
        with db.connection() as conn:
            db.lock(conn)
            challenge = conn.execute(
                "SELECT * FROM challenges WHERE phone=? AND purpose=? AND expires>? AND attempts>0",
                (phone, payload.purpose, now()),
            ).fetchone()
            if challenge and secrets.compare_digest(challenge["secret"], digest(payload.code)):
                account = conn.execute(
                    "SELECT * FROM accounts WHERE phone=? AND development=?", (phone, development)
                ).fetchone()
                if payload.purpose == "login" and account:
                    conn.execute("DELETE FROM challenges WHERE phone=?", (phone,))
                    return issue(conn, account["owner"], request, response)
                if payload.purpose == "reset" and not account:
                    conn.execute("DELETE FROM challenges WHERE phone=?", (phone,))
                    return {"action": "missing"}
                action = "reset" if account else "register"
                ticket = secrets.token_urlsafe(32)
                conn.execute(
                    "UPDATE challenges SET purpose=?,secret=?,expires=? WHERE phone=?",
                    (action + "-verified", digest(ticket), now() + 300, phone),
                )
                return {"action": action, "ticket": ticket}
            if challenge:
                conn.execute("UPDATE challenges SET attempts=attempts-1 WHERE phone=?", (phone,))
        # Commit the failed attempt before raising.
        raise HTTPException(400, "验证码错误或已失效，请检查后再试。")

    @api.post("/complete")
    def complete(payload: Complete, request: Request, response: Response):
        if not development:
            raise HTTPException(503, "短信服务尚未配置。")
        with db.connection() as conn:
            db.lock(conn)
            consumed = conn.execute(
                "DELETE FROM challenges WHERE phone=? AND purpose=? AND secret=? AND expires>?",
                (payload.phone, payload.action + "-verified", digest(payload.ticket), now()),
            )
            if not consumed.rowcount:
                raise HTTPException(400, "验证已过期，请重新获取验证码。")
            row = conn.execute("SELECT * FROM accounts WHERE phone=?", (payload.phone,)).fetchone()
            encoded = hasher.hash(payload.password)
            if payload.action == "register":
                if row:
                    raise HTTPException(409, "该手机号已注册，请登录。")
                user = secrets.token_hex(24)
                conn.execute("INSERT INTO guests(digest) VALUES(?)", (user,))
                conn.execute(
                    "INSERT INTO accounts(owner,phone,password_hash,nickname,development) VALUES(?,?,?,?,?)",
                    (user, payload.phone, encoded, "用户" + payload.phone[-4:], development),
                )
                if payload.includeSamples:
                    conn.executemany(
                        "INSERT INTO garments(owner,id,name,category) VALUES(?,?,?,?)",
                        [(user, x.id, x.name, x.category) for x in reversed(SAMPLES)],
                    )
            else:
                if not row or row["development"] != development:
                    raise HTTPException(400, "请重新验证手机号。")
                user = row["owner"]
                conn.execute("UPDATE accounts SET password_hash=? WHERE owner=?", (encoded, user))
                conn.execute("DELETE FROM devices WHERE owner=?", (user,))
            return issue(conn, user, request, response)

    def limit_password(request, key):
        with db.connection() as conn:
            db.lock(conn)
            conn.execute("DELETE FROM auth_attempts WHERE stamp<=?", (now() - 86400,))
            throttle(conn, "pw:" + key, 300, 10)
            throttle(conn, "pw-ip:" + request.client.host, 300, 60)

    @api.post("/login")
    def login(payload: Login, request: Request, response: Response):
        limit_password(request, payload.phone)
        with db.connection() as conn:
            row = conn.execute(
                "SELECT * FROM accounts WHERE phone=? AND development=?",
                (payload.phone, development),
            ).fetchone()
            valid = password_matches(row["password_hash"] if row else dummy, payload.password)
            if not valid or not row:
                raise HTTPException(400, "手机号或密码错误。")
            db.lock(conn)
            if not conn.execute(
                "SELECT 1 FROM accounts WHERE owner=? AND password_hash=?",
                (row["owner"], row["password_hash"]),
            ).fetchone():
                raise HTTPException(400, "密码已变更，请重新登录。")
            conn.execute("DELETE FROM auth_attempts WHERE bucket=?", ("pw:" + payload.phone,))
            return issue(conn, row["owner"], request, response)

    @api.post("/refresh")
    def refresh(payload: Device, request: Request, response: Response):
        key = device_key(payload, request)
        with db.connection() as conn:
            db.lock(conn)
            row = conn.execute(
                """SELECT d.owner FROM devices d JOIN accounts a ON a.owner=d.owner
                WHERE refresh=? AND expires>? AND a.development=?""",
                (digest(key or ""), now(), development),
            ).fetchone()
            if not row:
                raise HTTPException(401, "请重新登录。")
            return issue(conn, row["owner"], request, response, key)

    @api.post("/logout")
    def logout(payload: Device, request: Request, response: Response):
        with db.connection() as conn:
            conn.execute(
                "DELETE FROM devices WHERE refresh=?", (digest(device_key(payload, request) or ""),)
            )
        if web(request):
            response.delete_cookie(cookie_name(request), path="/v1/auth")
        return {"ok": True}

    @api.post("/password")
    def change(payload: Change, user: Owner, request: Request, response: Response):
        limit_password(request, user)
        with db.connection() as conn:
            old = conn.execute("SELECT * FROM accounts WHERE owner=?", (user,)).fetchone()
            if not password_matches(old["password_hash"], payload.current):
                raise HTTPException(400, "原密码错误。")
            if not conn.execute(
                "UPDATE accounts SET password_hash=? WHERE owner=? AND password_hash=?",
                (hasher.hash(payload.password), user, old["password_hash"]),
            ).rowcount:
                raise HTTPException(401, "请重新登录。")
            conn.execute("DELETE FROM devices WHERE owner=?", (user,))
            conn.execute("DELETE FROM challenges WHERE phone=?", (old["phone"],))
            return issue(conn, user, request, response)

    @api.post("/close")
    def request_closure(payload: CloseAccount, user: Owner, request: Request):
        limit_password(request, user)
        with db.connection() as conn:
            db.lock(conn, user)
            row = conn.execute(
                "SELECT password_hash FROM accounts WHERE owner=?", (user,)
            ).fetchone()
            if not row or not password_matches(row["password_hash"], payload.password):
                raise HTTPException(400, "密码错误。")
            deadline = now() + 7 * 86400
            conn.execute(
                "INSERT INTO closures VALUES(?,?) ON CONFLICT(owner) DO NOTHING", (user, deadline)
            )
            return {
                "deleteAt": conn.execute(
                    "SELECT expires FROM closures WHERE owner=?", (user,)
                ).fetchone()["expires"]
            }

    @api.post("/cancel-close")
    def cancel_closure(user: Pending):
        with db.connection() as conn:
            db.lock(conn, user)
            if not conn.execute(
                "DELETE FROM closures WHERE owner=? AND expires>?", (user, now())
            ).rowcount:
                raise HTTPException(409, "没有可以撤销的申请。")
            return public(conn.execute("SELECT * FROM accounts WHERE owner=?", (user,)).fetchone())

    @api.put("/account")
    def edit(payload: Personal, user: Owner):
        name = payload.nickname.strip()
        if not name or not name.isprintable():
            raise HTTPException(422, "请填写有效昵称。")
        with db.connection() as conn:
            conn.execute(
                "UPDATE accounts SET nickname=?, avatar=? WHERE owner=?",
                (name, avatar(payload.avatar), user),
            )
            return public(conn.execute("SELECT * FROM accounts WHERE owner=?", (user,)).fetchone())

    @api.post("/import")
    def migrate(payload: Import, user: Owner):
        # Both a local operator designation and possession of the old token are required.
        source = digest(payload.legacy)
        with db.connection() as conn:
            db.lock(conn)
            row = conn.execute("SELECT * FROM accounts WHERE owner=?", (user,)).fetchone()
            if not development or row["phone"] != import_phone:
                raise HTTPException(403, "此账号未获授权。")
            if row["imported_from"] == source:
                return {"ok": True}
            if (
                row["imported_from"]
                or not conn.execute(
                    """SELECT 1 FROM guests WHERE digest=? AND NOT EXISTS
                (SELECT 1 FROM accounts WHERE owner=? OR imported_from=?)""",
                    (source, source, source),
                ).fetchone()
            ):
                raise HTTPException(409, "旧数据不可用或已导入其他账号。")
            conn.execute(
                """INSERT INTO garments(owner,id,name,category)
                SELECT ?,id,name,category FROM garments WHERE owner=? ORDER BY seq ON CONFLICT(owner,id) DO NOTHING""",
                (user, source),
            )
            conn.execute("UPDATE accounts SET imported_from=? WHERE owner=?", (source, user))
            return {"ok": True}

    return api
