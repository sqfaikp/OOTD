import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.models import Garment, Item
from app.styling import KNIT, SAMPLES, rules

ITEM = {"id": "item-rain", "name": "苔绿色防雨夹克", "category": "outerwear"}
MAIN = KNIT.model_dump()


def guest(client, seed=False):
    response = client.post("/v1/sessions", json={"includeSamples": seed})
    assert response.status_code == 201
    return {"Authorization": "Bearer " + response.json()["token"]}


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(tmp_path / "wardrobe.sqlite3")) as client:
        yield client


def test_visitor_isolation_and_restart(tmp_path):
    path = tmp_path / "data.sqlite3"
    with TestClient(create_app(path)) as c:
        assert c.get("/health").json() == {"status": "ok"}
        a, b = guest(c), guest(c)
        assert c.get("/v1/garments").status_code == 401
        assert (
            c.post(
                "/v1/outfits", json={"mode": "free"}, headers={"Authorization": "Bearer wrong"}
            ).status_code
            == 401
        )
        assert c.post("/v1/garments", json=ITEM, headers=a).status_code == 201
        assert c.post("/v1/garments", json=ITEM, headers=a).status_code == 409
        assert c.get("/v1/garments", headers=b).json() == []
        url = "/v1/garments/item-rain"
        edit = {"name": "橄榄绿短夹克", "category": "outerwear"}
        assert c.get(url, headers=b).status_code == 404
        assert c.put(url, headers=b, json=edit).status_code == 404
        assert c.delete(url, headers=b).status_code == 404
        assert c.put(url, headers=a, json=edit).status_code == 200
    assert a["Authorization"].split()[1].encode() not in path.read_bytes()
    with TestClient(create_app(path)) as c:
        assert c.get(url, headers=a).json() == {**ITEM, **edit}
        assert c.delete(url, headers=a).status_code == 204
        assert c.get("/v1/garments", headers=a).json() == []


@pytest.mark.parametrize(
    "fields",
    [
        {"name": "  "},
        {"id": "knit"},
        {"category": "bag"},
        {"uri": "file:///local.jpg"},
        {"name": "长" * 81},
    ],
)
def test_invalid_input(client, fields):
    headers = guest(client)
    assert client.post("/v1/garments", json={**ITEM, **fields}, headers=headers).status_code == 422
    assert client.get("/v1/garments", headers=headers).json() == []


def test_samples_and_strict_matching(client):
    headers = guest(client, True)
    fixture = Path(__file__).resolve().parents[2] / "mobile/assets/wardrobe.json"
    if fixture.is_file():
        expected = json.loads(fixture.read_text(encoding="utf-8"))["items"]
        assert client.get("/v1/garments", headers=headers).json() == [
            {k: item[k] for k in ("id", "name", "category")} for item in expected
        ]

    def get(**kwargs):
        res = client.post("/v1/outfits", json={"mode": "closet", **kwargs}, headers=headers)
        assert res.status_code == 200, res.text
        assert res.json()["provider"] == "rules"
        return [[x["id"] for x in look["items"]] for look in res.json()["looks"]]

    assert get(main=MAIN) == [["knit", "W01"], ["knit", "W03"]]
    assert get(main=MAIN, text="不要迷彩") == [["knit", "W01"]]
    assert get(main=MAIN, owned=[]) == []
    assert len(get(text="周末看展")) == 4
    assert get(main=MAIN, owned=[{"id": "W01", "category": "footwear", "name": "假鞋"}]) == [
        ["knit", "W01"]
    ]
    assert client.delete("/v1/garments/W01", headers=headers).status_code == 204
    assert get(main=MAIN, noCamo=True) == []
    assert len(client.get("/v1/garments", headers=headers).json()) == 3
    for bad in ["W01", "item-not-mine"]:
        assert (
            client.post(
                "/v1/outfits", headers=headers, json={"mode": "closet", "owned": [{"id": bad}]}
            ).status_code
            == 409
        )


def test_custom_items_only(client):
    h = guest(client)
    payload = {"mode": "closet", "main": ITEM}

    def match():
        return client.post("/v1/outfits", headers=h, json=payload).json()["looks"]

    assert match() == []
    for i in [SAMPLES[1], SAMPLES[0]]:
        assert (
            client.post(
                "/v1/garments", headers=h, json={**i.model_dump(), "id": "item-" + i.id}
            ).status_code
            == 201
        )
    assert [x["id"] for x in match()[0]["items"]] == ["item-rain", "item-W02", "item-W01"]
    assert len(client.get("/v1/garments", headers=h).json()) == 2


@pytest.mark.parametrize("category", ["top", "outerwear", "bottom", "footwear"])
def test_free_mode_with_no_inventory(client, category):
    h = guest(client)
    main = Garment(id="photo-1", category=category, name="本次主单品").model_dump()
    looks = client.post(
        "/v1/outfits", json={"mode": "free", "main": main, "text": "上班通勤"}, headers=h
    ).json()["looks"]
    assert len(looks) == 3 and looks[0]["title"] == "简约通勤"
    assert all(main in look["items"] for look in looks)
    assert client.get("/v1/garments", headers=h).json() == []


def test_invalid_provider_result_rejected(tmp_path):
    def bad(q, stock):
        result = rules(q, stock)
        result.looks[0].items.append(Item(id="fake", category="footwear", name="虚构鞋"))
        return result

    with TestClient(create_app(tmp_path / "data.db", bad)) as c:
        h = guest(c, True)
        assert (
            c.post("/v1/outfits", headers=h, json={"mode": "closet", "main": MAIN}).status_code
            == 502
        )


def test_local_web_only(client):
    local = client.options(
        "/v1/outfits",
        headers={"Origin": "http://127.0.0.1:8090", "Access-Control-Request-Method": "POST"},
    )
    assert local.status_code == 200
    assert (
        "access-control-allow-origin"
        not in client.get("/health", headers={"Origin": "https://example.org"}).headers
    )
