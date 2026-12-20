import secrets

import pytest
from fastapi.testclient import TestClient

from app import accounts
from app.database import Database, digest
from app.main import create_app

PHONE = "13900000861"
PASSWORD = "Studio121"
AUTH = "/v1/auth/"


def headers(session):
    return {"Authorization": "Bearer " + session["access"]}


def challenge(c, purpose="login", phone=PHONE):
    require = {"phone": phone, "purpose": purpose}
    result = c.post(AUTH + "code", json=require)
    assert result.status_code == 200 and result.headers["Cache-Control"] == "no-store"
    return {**require, "code": result.json()["mockCode"]}


def proof(c, phone=PHONE, purpose="login"):
    result = c.post(AUTH + "verify", json=challenge(c, purpose, phone))
    assert result.status_code == 200
    return {"phone": phone, **result.json()}


def register(c, phone=PHONE):
    response = c.post(AUTH + "complete", json={**proof(c, phone), "password": PASSWORD})
    assert response.status_code == 200
    return response.json()


def login(c, password=PASSWORD):
    return c.post(AUTH + "login", json={"phone": PHONE, "password": password})


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path / "dev.db", mock_sms=True, import_phone=PHONE)) as c:
        yield c


def test_registration_requires_verified_phone_and_mixed_password(client, tmp_path):
    c = client
    assert c.post("/v1/sessions", json={}).status_code == 404
    assert c.get("/v1/capabilities").status_code == 401
    assert c.post(AUTH + "code", json={"phone": "123", "purpose": "login"}).status_code == 422
    data = proof(c)
    assert data["action"] == "register"
    assert login(c).status_code == 400
    for bad in (
        "a1234567",
        "a123456789012345",
        "123456789",
        "abcdefghi",
        "abc12345!",
        " abc123456",
    ):
        response = c.post(AUTH + "complete", json={**data, "password": bad})
        assert response.status_code == 422 and bad not in response.text
    good = {**data, "password": PASSWORD}
    assert c.post(AUTH + "complete", json={**good, "phone": "13900000863"}).status_code == 400
    assert c.post(AUTH + "complete", json={**good, "action": "reset"}).status_code == 400
    session = c.post(AUTH + "complete", json=good).json()
    assert c.post(AUTH + "complete", json=good).status_code == 400
    assert session["account"]["phone"] == "139****0861"
    assert c.get("/v1/garments", headers=headers(session)).json() == []
    raw = (tmp_path / "dev.db").read_bytes()
    assert b"$argon2id$" in raw
    assert all(
        x.encode() not in raw
        for x in (session["refresh"], session["access"], PASSWORD, data["ticket"])
    )


def test_codes_expire_are_single_use_and_rate_limited(client, monkeypatch):
    t = 1700000000
    monkeypatch.setattr(accounts, "now", lambda: t)
    check = challenge(client)
    assert client.post(AUTH + "code", json={"phone": PHONE, "purpose": "reset"}).status_code == 429
    assert client.post(AUTH + "verify", json={**check, "purpose": "reset"}).status_code == 400
    wrong = "000001" if check["code"] == "000000" else "000000"
    for _ in range(5):
        assert client.post(AUTH + "verify", json={**check, "code": wrong}).status_code == 400
    assert client.post(AUTH + "verify", json=check).status_code == 400
    t += 60
    check = challenge(client)
    t += 300
    assert client.post(AUTH + "verify", json=check).status_code == 400
    check = challenge(client)
    ticket = client.post(AUTH + "verify", json=check).json()
    assert client.post(AUTH + "verify", json=check).status_code == 400
    t += 301
    assert (
        client.post(
            AUTH + "complete", json={**ticket, "phone": PHONE, "password": PASSWORD}
        ).status_code
        == 400
    )
    for _ in range(7):
        challenge(client)
        t += 61
    assert client.post(AUTH + "code", json={"phone": PHONE, "purpose": "login"}).status_code == 429


def test_device_expiry_password_change_and_recovery(client, monkeypatch):
    t = 1700000000
    monkeypatch.setattr(accounts, "now", lambda: t)
    c = client
    a = register(c)
    b = login(c).json()
    assert b["account"] == a["account"] and a["refresh"] != b["refresh"]
    t += 61
    sms = c.post(AUTH + "verify", json=challenge(c)).json()
    assert sms["account"] == a["account"]
    assert c.post(AUTH + "logout", json={"refresh": sms["refresh"]}).is_success
    assert c.get("/v1/garments", headers=headers(sms)).status_code == 401
    assert c.get("/v1/garments", headers=headers(a)).is_success
    assert c.get("/v1/garments", headers=headers(b)).is_success
    t += 901
    assert c.get("/v1/garments", headers=headers(a)).status_code == 401

    def refresh(s):
        return c.post(AUTH + "refresh", json={"refresh": s["refresh"]})

    assert refresh(sms).status_code == 401
    current = refresh(a).json()
    newpw = "NewPassword1234"
    assert (
        c.post(
            AUTH + "password",
            headers=headers(current),
            json={"current": "wrong", "password": newpw},
        ).status_code
        == 400
    )
    updated = c.post(
        AUTH + "password", headers=headers(current), json={"current": PASSWORD, "password": newpw}
    ).json()
    assert refresh(b).status_code == 401
    assert refresh(current).status_code == 401
    assert refresh(updated).is_success
    assert login(c).status_code == 400
    assert login(c, newpw).is_success
    reset = proof(c, purpose="reset")
    result = c.post(AUTH + "complete", json={**reset, "password": PASSWORD}).json()
    assert refresh(updated).status_code == 401
    assert refresh(result).is_success
    assert login(c, newpw).status_code == 400
    assert login(c).is_success
    t += accounts.DEVICE_SECONDS + 1
    assert refresh(result).status_code == 401


def test_browser_session_and_profile(client):
    c = client
    c.headers["X-OOTD-Client"] = "web"
    s = register(c)
    assert "refresh" not in s
    response = login(c)
    assert "HttpOnly" in response.headers["set-cookie"]
    assert "samesite=strict" in response.headers["set-cookie"].lower()
    assert c.post(AUTH + "refresh", json={}).is_success
    assert (
        c.put(
            AUTH + "account",
            json={"nickname": "小吴", "avatar": "file:///private"},
            headers=headers(s),
        ).status_code
        == 422
    )
    assert c.put(AUTH + "account", json={"nickname": "小吴"}, headers=headers(s)).is_success
    assert c.post(AUTH + "refresh", json={}).json()["account"]["nickname"] == "小吴"
    c.post(AUTH + "logout", json={})
    assert c.post(AUTH + "refresh", json={}).status_code == 401


def test_mock_disabled_by_default_and_not_remote(client, tmp_path):
    dev = register(client)
    with TestClient(create_app(tmp_path / "dev.db")) as c:
        assert c.post(AUTH + "code", json={"phone": PHONE, "purpose": "login"}).status_code == 503
        assert c.get("/v1/garments", headers=headers(dev)).status_code == 401
        assert c.post(AUTH + "refresh", json={"refresh": dev["refresh"]}).status_code == 401
        assert login(c).status_code == 400
    with TestClient(
        create_app(tmp_path / "dev.db", mock_sms=True), client=("192.0.2.1", 1234)
    ) as c:
        assert c.post(AUTH + "code", json={"phone": PHONE, "purpose": "login"}).status_code == 403


def test_legacy_migration_only_for_designated_owner(client, tmp_path):
    old = secrets.token_urlsafe(32)
    with Database(tmp_path / "dev.db").connection() as db:
        db.execute("INSERT INTO guests(digest) VALUES(?)", (digest(old),))
        db.execute(
            "INSERT INTO garments(owner,id,name,category) VALUES(?,'item-7','原上衣','top')",
            (digest(old),),
        )
    assert client.get("/v1/garments", headers={"Authorization": "Bearer " + old}).status_code == 401
    designated = register(client)
    other = register(client, "13800000000")

    def claim(session, token=old):
        return client.post(AUTH + "import", headers=headers(session), json={"legacy": token})

    assert claim(other).status_code == 403
    assert claim(designated, "x" * 40).status_code == 409
    assert claim(designated).is_success
    assert claim(designated).is_success
    assert len(client.get("/v1/garments", headers=headers(designated)).json()) == 1
    assert client.get("/v1/garments", headers=headers(other)).json() == []
