import pytest
from fastapi.testclient import TestClient

from iphone_preview import PORT, TEST_PHONE, lan_address, preview

PC = "192.168.1.20"
PHONE = "192.168.1.21"


def test_preview_isolated_and_password_only(tmp_path, monkeypatch):
    monkeypatch.setenv("OOTD_ENABLE_AI", "1")
    monkeypatch.setenv("OOTD_MOCK_SMS", "1")
    api, password = preview(tmp_path, PC, PHONE)
    url = f"http://{PC}:{PORT}"
    with TestClient(api, base_url=url, client=(PHONE, 51234)) as client:
        assert client.get("/v1/library").status_code == 401
        assert client.post("/v1/auth/code").status_code == 403
        assert client.post("/v1/auth/login", headers={"Host": "other.test"}).status_code == 403
        assert client.post("/v1/auth/login", headers={"Origin": url}).status_code == 403
        body = {"phone": TEST_PHONE, "password": password}
        result = client.post("/v1/auth/login", json=body).json()
        client.headers.update({"Authorization": "Bearer " + result["access"]})
        assert client.get("/v1/capabilities").json() == {"seedream": False, "deepseek": False}
        assert len(client.get("/v1/library").json()["document"]["owned"]) == 4
        assert client.post("/v1/auth/refresh", json={"refresh": result["refresh"]}).is_success
    with TestClient(api, base_url=url, client=("192.168.1.22", 51235)) as other:
        assert (
            other.post("/v1/auth/login", headers={"X-Forwarded-For": PHONE}, json=body).status_code
            == 403
        )
    with pytest.raises(FileExistsError):
        preview(tmp_path, PC, PHONE)


def test_preview_refuses_invalid_addresses(tmp_path):
    for address in ("0.0.0.0", "127.0.0.1", "::1", "8.8.8.8", "169.254.0.1", "192.168.1.2:8000"):
        with pytest.raises(ValueError):
            lan_address(address)
    with pytest.raises(ValueError):
        preview(tmp_path, PC, PC)
