"""Account-scoped snapshots, inventory recycling and image retention."""

import base64
import io
import json
import re
import secrets
import time
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from PIL import Image, ImageOps
from pydantic import BaseModel, ConfigDict, Field

from .providers import ModelProfile

DAY = 86400
MEDIA_KEY = re.compile(r"[A-Za-z0-9_-]{4,100}(?:\.[a-zA-Z0-9]{2,5})?")
EMPTY = {"owned": [], "history": [], "favorites": [], "preference": "", "gapAnswers": {}}


def now():
    return int(time.time())


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


class Document(BaseModel):
    model_config = ConfigDict(extra="forbid")
    owned: list[dict]
    history: list[dict] = Field(max_length=50)
    favorites: list[dict]
    session: dict | None = None
    profile: ModelProfile | None = None
    profileRevision: str | None = None
    preference: str = Field(max_length=100)
    gapAnswers: dict


class Change(BaseModel):
    revision: int = Field(ge=0)
    document: Document


class Upload(BaseModel):
    image: str = Field(max_length=16_000_000)
    render: bool = False


def walk(value):
    if isinstance(value, list):
        for item in value:
            yield from walk(item)
    elif isinstance(value, dict):
        yield value
        for child in value.values():
            yield from walk(child)


def references(doc, keys=("uri", "rendered")):
    return {node[k] for node in walk(doc) for k in keys if node.get(k)}


def check(doc):
    if len(encode(doc)) > 6_000_000:
        raise HTTPException(413, "记录过大，请整理收藏。")
    try:
        for record in (
            doc["history"] + doc["favorites"] + ([doc["session"]] if doc.get("session") else [])
        ):
            if not isinstance(record["query"], dict) or not isinstance(record["id"], str):
                raise ValueError
            looks = record["looks"]
            if not isinstance(looks, list) or not isinstance(record["index"], int):
                raise ValueError
            if not (
                (not looks and record["index"] == 0 and record not in doc["favorites"])
                or 0 <= record["index"] < len(looks)
            ):
                raise ValueError
            for look in looks:
                if (
                    not isinstance(look["items"], list)
                    or len(look.get("versions", [])) > 6
                    or not isinstance(look["title"], str)
                ):
                    raise ValueError
                if any(not isinstance(item["id"], str) for item in look["items"]):
                    raise ValueError
        for item in doc["owned"]:
            if not isinstance(item["id"], str):
                raise ValueError
        for node in walk(doc):
            for k in ("uri", "rendered"):
                if k in node and node[k] and not MEDIA_KEY.fullmatch(node[k]):
                    raise ValueError
    except (KeyError, TypeError, ValueError) as exc:
        raise HTTPException(422, "存档格式错误。") from exc


def read(conn, user):
    row = conn.execute("SELECT revision,document FROM libraries WHERE owner=?", (user,)).fetchone()
    version, doc = (row["revision"], json.loads(row["document"])) if row else (0, dict(EMPTY))
    extras = {x["id"]: x for x in doc["owned"]}
    rows = conn.execute(
        "SELECT id,name,category FROM garments WHERE owner=? ORDER BY seq DESC", (user,)
    )
    doc["owned"] = [{**extras.get(x["id"], {}), **dict(x)} for x in rows]
    return version, doc


def write(conn, user, doc):
    conn.execute(
        """INSERT INTO libraries(owner,revision,document) VALUES(?,1,?)
        ON CONFLICT(owner) DO UPDATE SET revision=libraries.revision+1, document=excluded.document""",
        (user, encode(doc)),
    )


def bin_item(conn, user, kind, label, item):
    conn.execute(
        "INSERT INTO recycle VALUES(?,?,?,?,?,?)",
        (user, secrets.token_hex(12), kind, str(label)[:80], encode(item), now() + 7 * DAY),
    )


def remove_garment(db, user, key):
    with db.connection() as conn:
        db.lock(conn, user)
        _, doc = read(conn, user)
        item = next((x for x in doc["owned"] if x["id"] == key), None)
        if (
            not item
            or not conn.execute("DELETE FROM garments WHERE owner=? AND id=?", (user, key)).rowcount
        ):
            return False
        bin_item(conn, user, "garment", item["name"], item)
        doc["owned"].remove(item)
        write(conn, user, doc)
        return True


def record_key(kind, record):
    if kind == "history":
        return record["id"]
    return tuple(sorted(i["id"] for i in record["looks"][record["index"]]["items"]))


def trash_removed(conn, user, old, new):
    for kind in ("history", "favorites"):
        kept = {record_key(kind, x) for x in new[kind]}
        for x in old[kind]:
            if record_key(kind, x) not in kept:
                label = x["query"].get("text") or (
                    x["looks"][x["index"]]["title"] if x["looks"] else "穿搭咨询"
                )
                bin_item(conn, user, kind, label, x)


def snapshot(conn, user):
    version, doc = read(conn, user)
    rows = conn.execute(
        "SELECT id,kind,label,expires FROM recycle WHERE owner=? AND expires>? ORDER BY expires DESC",
        (user, now()),
    )
    return {"revision": version, "document": doc, "trash": [dict(x) for x in rows]}


def jpeg(data):
    try:
        head, body = data.image.split(",", 1)
        if not head.startswith("data:image/") or not head.endswith(";base64"):
            raise ValueError
        raw = base64.b64decode(body, validate=True)
        with Image.open(io.BytesIO(raw), formats=["JPEG", "PNG", "WEBP"]) as src:
            if src.width * src.height > 36_000_000:
                raise ValueError
            image = ImageOps.exif_transpose(src)
            size = 2560 if data.render else 1440
            image.thumbnail((size, size))
            out = io.BytesIO()
            image.convert("RGB").save(out, "JPEG", quality=92 if data.render else 85, optimize=True)
            return out.getvalue()
    except (ValueError, OSError, Image.DecompressionBombError) as exc:
        raise HTTPException(422, "照片无法读取，请重新选择。") from exc


def media_path(db, user, key):
    if not MEDIA_KEY.fullmatch(key) or not re.fullmatch("[a-f0-9]{48}", user):
        raise HTTPException(422, "无效的图片编号。")
    return db.media / user / (key + ".jpg")


def routes(db, owner):
    api = APIRouter(prefix="/v1/library")
    Owner = Annotated[str, Depends(owner)]

    @api.get("")
    def library(user: Owner):
        with db.connection() as conn:
            db.lock(conn, user)
            return snapshot(conn, user)

    @api.put("")
    def sync(payload: Change, user: Owner):
        doc = payload.document.model_dump(exclude_none=True)
        check(doc)
        with db.connection() as conn:
            db.lock(conn, user)
            version, old = read(conn, user)
            if version != payload.revision:
                raise HTTPException(409, "其他设备有更新，请合并后重试。")
            media = {x["id"] for x in conn.execute("SELECT id FROM media WHERE owner=?", (user,))}
            if not references(doc) <= media:
                raise HTTPException(422, "图片尚未同步完成。")
            # Only /garments can add or change real inventory.
            extras = {x["id"]: x for x in doc["owned"]}
            doc["owned"] = [
                {**extras.get(x["id"], {}), **{k: x[k] for k in ("id", "name", "category")}}
                for x in old["owned"]
            ]
            trash_removed(conn, user, old, doc)
            write(conn, user, doc)
            return snapshot(conn, user)

    @api.put("/media/{key}")
    def upload(key: str, payload: Upload, user: Owner):
        path = media_path(db, user, key)
        content = jpeg(payload)
        with db.connection() as conn:
            db.lock(conn, user)
            inserted = conn.execute(
                "INSERT INTO media VALUES(?,?,?) ON CONFLICT(owner,id) DO NOTHING",
                (user, key, now()),
            )
            if inserted.rowcount or not path.exists():
                path.parent.mkdir(parents=True, exist_ok=True)
                tmp = path.with_suffix(".part")
                tmp.write_bytes(content)
                tmp.replace(path)
        return {"id": key}

    @api.get("/media/{key}")
    def download(key: str, user: Owner):
        path = media_path(db, user, key)
        with db.connection() as conn:
            found = conn.execute(
                "SELECT 1 FROM media WHERE owner=? AND id=?", (user, key)
            ).fetchone()
            if not found or not path.is_file():
                raise HTTPException(404, "图片已过期或不存在。")
            return {
                "image": "data:image/jpeg;base64," + base64.b64encode(path.read_bytes()).decode()
            }

    @api.post("/restore/{key}")
    def restore(key: str, user: Owner):
        with db.connection() as conn:
            db.lock(conn, user)
            row = conn.execute(
                "SELECT kind,document FROM recycle WHERE id=? AND owner=? AND expires>?",
                (key, user, now()),
            ).fetchone()
            if not row:
                raise HTTPException(404, "回收站记录不存在或已过期。")
            _, doc = read(conn, user)
            kind = row["kind"]
            item = json.loads(row["document"])
            if kind == "garment":
                if not conn.execute(
                    """INSERT INTO garments(owner,id,name,category) VALUES(?,?,?,?)
                    ON CONFLICT(owner,id) DO NOTHING""",
                    (user, item["id"], item["name"], item["category"]),
                ).rowcount:
                    raise HTTPException(409, "衣橱已有该记录。")
                doc["owned"].insert(0, item)
            else:
                if any(record_key(kind, x) == record_key(kind, item) for x in doc[kind]):
                    raise HTTPException(409, "该记录已存在。")
                doc[kind].insert(0, item)
                if kind == "history" and len(doc[kind]) > 50:
                    older = doc[kind].pop()
                    bin_item(conn, user, kind, older["query"].get("text") or "穿搭咨询", older)
            conn.execute("DELETE FROM recycle WHERE owner=? AND id=?", (user, key))
            write(conn, user, doc)
            return snapshot(conn, user)

    return api


def cleanup(db):
    """Run on startup and periodically. Expiry uses the first upload, never the last read."""
    stamp = now()
    with db.connection() as conn:
        users = [
            x["owner"]
            for x in conn.execute(
                """SELECT owner FROM closures WHERE expires<=?
            UNION SELECT owner FROM recycle WHERE expires<=?
            UNION SELECT owner FROM media WHERE created<=?""",
                (stamp, stamp, stamp - 3600),
            )
        ]
    for user in users:
        removed = []
        with db.connection() as conn:
            db.lock(conn, user)
            closing = conn.execute(
                "SELECT 1 FROM closures WHERE owner=? AND expires<=?", (user, stamp)
            ).fetchone()
            media = {
                x["id"]: x["created"]
                for x in conn.execute("SELECT id,created FROM media WHERE owner=?", (user,))
            }
            if closing:
                row = conn.execute(
                    "SELECT phone,imported_from FROM accounts WHERE owner=?", (user,)
                ).fetchone()
                conn.execute("DELETE FROM challenges WHERE phone=?", (row["phone"],))
                conn.execute(
                    "DELETE FROM auth_attempts WHERE bucket IN (?,?,?,?)",
                    (
                        "pw:" + user,
                        "pw:" + row["phone"],
                        "day:" + row["phone"],
                        "sms:" + row["phone"],
                    ),
                )
                conn.execute("DELETE FROM accounts WHERE owner=?", (user,))
                conn.execute("DELETE FROM guests WHERE digest=?", (user,))
                if row["imported_from"]:
                    conn.execute(
                        "DELETE FROM guests WHERE digest=? AND NOT EXISTS(SELECT 1 FROM accounts WHERE owner=?)",
                        (row["imported_from"], row["imported_from"]),
                    )
                removed = list(media)
            else:
                _, doc = read(conn, user)
                changed = conn.execute(
                    "DELETE FROM recycle WHERE owner=? AND expires<=?", (user, stamp)
                ).rowcount
                trash = [
                    (x["id"], json.loads(x["document"]))
                    for x in conn.execute("SELECT id,document FROM recycle WHERE owner=?", (user,))
                ]
                protected = set()
                for record in doc["favorites"]:
                    protected.update(references(record["looks"][record["index"]], ("rendered",)))
                all_docs = [doc] + [x for _, x in trash]
                expired = (
                    {k for k, created in media.items() if created <= stamp - 30 * DAY}
                    - protected
                    - references(all_docs, ("uri",))
                )
                if expired:
                    for node in walk(all_docs):
                        if node.get("rendered") in expired:
                            node.pop("rendered")
                            node.pop("renderRevision", None)
                            changed = True
                    for key, item in trash:
                        conn.execute(
                            "UPDATE recycle SET document=? WHERE owner=? AND id=?",
                            (encode(item), user, key),
                        )
                if changed:
                    write(conn, user, doc)
                used = references(all_docs)
                removed = [
                    k for k, created in media.items() if created <= stamp - 3600 and k not in used
                ]
                for key in removed:
                    conn.execute("DELETE FROM media WHERE owner=? AND id=?", (user, key))
        for key in removed:
            media_path(db, user, key).unlink(missing_ok=True)
