from fastapi.testclient import TestClient

from app.main import create_app
from launch_ai import ORIGIN, serve_web


def test_mobile_launcher_only_serves_the_export_and_same_origin_api(tmp_path):
    web = tmp_path / "web"
    web.mkdir()
    (web / "index.html").write_text("OOTD mobile", encoding="utf-8")
    (web / "asset.js").write_text("asset", encoding="utf-8")
    api = serve_web(create_app(tmp_path / "app.db"), web, ORIGIN)
    with TestClient(api, base_url=ORIGIN) as c:
        for route in ("/", "/wardrobe", "/profile"):
            assert c.get(route).text == "OOTD mobile"
        assert c.get("/asset.js").text == "asset"
        assert c.get("/app.db").status_code == 404
        assert c.get("/health").status_code == 200
        assert c.get("/", headers={"Host": "other.test"}).status_code == 403
        foreign = {"Origin": "http://127.0.0.1:7777"}
        assert c.post("/v1/sessions", json={}, headers=foreign).status_code == 403
        result = c.post("/v1/sessions", json={}, headers={"Origin": ORIGIN})
        assert result.status_code == 201
        assert result.headers["X-Frame-Options"] == "DENY"
