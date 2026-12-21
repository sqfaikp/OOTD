import base64
import io
import os
from contextlib import nullcontext

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import accounts, library
from app.database import Database
from migrate import sandbox_postgres
from tests.accounts import create_app, signup

URL = "/v1/library"


@pytest.fixture
def env(tmp_path, monkeypatch):
    clock = [1800000000]
    monkeypatch.setattr(library, "now", lambda: clock[0])
    monkeypatch.setattr(accounts, "now", lambda: clock[0])
    pg = os.getenv("TEST_POSTGRES") == "1"
    with sandbox_postgres() if pg else nullcontext(tmp_path / "test.db") as path:
        db = Database(path)
        db.media = tmp_path / "images"
        with TestClient(create_app(path, media_dir=db.media)) as c:
            token = signup(c, False)
            c.headers.update({"Authorization": "Bearer " + token})
            yield c, db, clock
        if db.engine:
            db.engine.dispose()


def upload(c, name):
    img = io.BytesIO()
    Image.new("RGB", (1660, 512), "red").save(img, "PNG")
    body = {"image": "data:image/png;base64," + base64.b64encode(img.getvalue()).decode()}
    assert c.put(URL + "/media/" + name, json=body).is_success


def advance(db, clock, days):
    clock[0] += days * 86400
    library.cleanup(db)


def test_cloud_account_image_and_trash(env):
    c, db, clock = env
    item = {"id": "item-dress", "name": "衬衫", "category": "top"}
    assert c.post("/v1/garments", json=item).is_success
    upload(c, "photo1")
    first = c.get(URL).json()
    doc = first["document"]
    doc["owned"][0]["uri"] = "photo1"
    doc["profile"] = {"heightCm": 176}
    doc["history"] = [
        {
            "id": "1",
            "query": {"text": "搭配"},
            "looks": [{"items": [doc["owned"][0]], "title": "通勤"}],
            "index": 0,
        }
    ]
    assert c.put(URL, json=first).is_success
    assert c.put(URL, json=first).status_code == 409
    image = c.get(URL + "/media/photo1").json()["image"]
    assert Image.open(io.BytesIO(base64.b64decode(image.split(",")[1]))).width == 1440
    other = {"Authorization": "Bearer " + signup(c, False)}
    assert c.get(URL + "/media/photo1", headers=other).status_code == 404
    assert not c.get(URL, headers=other).json()["document"]["owned"]
    assert c.delete("/v1/garments/item-dress").is_success
    after = c.get(URL).json()
    assert after["document"]["history"] == doc["history"] and not after["document"]["owned"]
    restore = URL + "/restore/" + after["trash"][0]["id"]
    assert c.post(restore, headers=other).status_code == 404
    assert c.post(restore).json()["document"]["owned"] == doc["owned"]
    update = c.get(URL).json()
    update["document"]["history"] = []
    trash = c.put(URL, json=update).json()["trash"]
    assert len(trash) == 1
    advance(db, clock, 7)
    with db.connection() as conn:
        assert not conn.execute("SELECT 1 FROM recycle").fetchone()
        assert conn.execute("SELECT 1 FROM media").fetchone()


def test_favorites_and_expiry(env):
    c, db, clock = env
    state = c.get(URL).json()
    for i in ("plain", "saved"):
        upload(c, i)
    history = [
        {
            "id": k,
            "index": 0,
            "query": {},
            "looks": [{"title": "图", "items": [{"id": k}], "rendered": k}],
        }
        for k in ("saved", "plain")
    ]
    state["document"].update(history=history, favorites=history[:1])
    assert c.put(URL, json=state).is_success
    advance(db, clock, 30)
    with db.connection() as conn:
        user = conn.execute("SELECT owner FROM accounts").fetchone()["owner"]
        _, data = library.read(conn, user)
        assert "rendered" not in data["history"][1]["looks"][0]
        assert data["history"][0]["looks"][0]["rendered"] == "saved"
        assert [r["id"] for r in conn.execute("SELECT id FROM media")] == ["saved"]
        assert not library.media_path(db, user, "plain").exists()


def test_closure(env):
    c, db, clock = env
    upload(c, "photo1")
    url = "/v1/auth/close"
    assert c.post(url, json={"password": "wrong"}).status_code == 400
    assert c.post(url, json={"password": "Test12345"}).json()["deleteAt"] == clock[0] + 7 * 86400
    assert c.get(URL).status_code == 401
    assert c.post("/v1/auth/cancel-close").is_success
    assert c.get(URL).is_success
    assert c.post(url, json={"password": "Test12345"}).is_success
    advance(db, clock, 6)
    with db.connection() as conn:
        assert conn.execute("SELECT 1 FROM accounts").fetchone()
    advance(db, clock, 1)
    for table in [
        "media",
        "libraries",
        "accounts",
        "devices",
        "guests",
        "closures",
        "garments",
        "recycle",
    ]:
        with db.connection() as conn:
            assert not conn.execute(f"SELECT 1 FROM {table}").fetchone()
    assert not list(db.media.rglob("*.jpg"))


def test_snapshot_rejects_unsafe_or_missing_media(env):
    c, _, _ = env
    data = c.get(URL).json()
    for uri in ("../escape", "https://example.com", "file:///etc", "missing"):
        data["document"]["owned"] = [{"id": "item-x", "uri": uri}]
        assert c.put(URL, json=data).status_code == 422
    assert c.get(URL).json()["revision"] == 0


def test_unstar_and_restore_history(env):
    c, db, clock = env
    upload(c, "image9")
    data = c.get(URL).json()
    look = {"title": "通勤", "items": [{"id": "top1"}], "rendered": "image9"}
    entry = {"id": "record", "query": {}, "index": 0, "looks": [look]}
    data["document"].update(history=[entry], favorites=[entry])
    data = c.put(URL, json=data).json()
    data["document"]["history"] = []
    deleted = c.put(URL, json=data).json()
    assert c.post(URL + "/restore/" + deleted["trash"][0]["id"]).json()["document"]["history"] == [
        entry
    ]
    data = c.get(URL).json()
    data["document"]["favorites"] = []
    deleted = c.put(URL, json=data).json()
    assert deleted["trash"][0]["kind"] == "favorites"
    advance(db, clock, 31)
    with db.connection() as conn:
        assert not conn.execute("SELECT id FROM media").fetchone()


def test_reject_invalid_versions_and_stock_injection(env):
    c, _, _ = env
    data = c.get(URL).json()
    data["document"]["owned"] = [{"id": "item-ghost", "name": "未入库", "category": "top"}]
    saved = c.put(URL, json=data).json()
    assert not saved["document"]["owned"]
    saved["document"]["history"] = [
        {
            "id": "t",
            "query": {},
            "index": 0,
            "looks": [{"title": "通勤", "items": [], "versions": [{}] * 7}],
        }
    ]
    assert c.put(URL, json=saved).status_code == 422
    assert c.get(URL).json()["revision"] == saved["revision"]
