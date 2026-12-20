import json

import pytest
from fastapi.testclient import TestClient

from app.deepseek import DeepSeekPlanner
from app.main import create_app
from app.models import Request
from app.styling import SAMPLES, InvalidPlan, recommend
from live_check import MAIN, run


def test_dry_run_with_mock():
    calls = []

    def mock(payload):
        calls.append(payload)
        return json.dumps(
            {
                "looks": [
                    {
                        "ids": [MAIN["id"], "item-A", "item-D", "item-H"],
                        "title": "通勤",
                        "reason": "测试",
                    },
                    {
                        "ids": [MAIN["id"], "item-B", "item-E", "item-H"],
                        "title": "看展",
                        "reason": "测试",
                    },
                ]
            }
        )

    assert all(run(mock)["checks"].values())
    assert len(calls) == 1
    data = json.loads(calls[0]["messages"][1]["content"])
    assert len(data["stock"]) == 9
    assert all(set(item) == {"name", "category", "id"} for item in data["stock"])


@pytest.mark.parametrize(
    "response",
    [
        "not JSON",
        '{"looks":[{"title":"A","reason":"B","ids":["fake","W01"]}]}',
        '{"looks":[{"title":"A","reason":"B","ids":["W01","W03"]}]}',
    ],
)
def test_model_cannot_bypass_catalog(tmp_path, response):
    with TestClient(create_app(tmp_path / "db", DeepSeekPlanner(lambda _: response))) as c:
        token = c.post("/v1/sessions", json={"includeSamples": True}).json()["token"]
        assert (
            c.post(
                "/v1/outfits",
                headers={"Authorization": "Bearer " + token},
                json={"mode": "closet", "main": MAIN},
            ).status_code
            == 502
        )


PANTS = {"id": "photo-1777000123456", "category": "bottom", "name": "黑灰迷彩抽绳工装长裤"}


def test_uploaded_pants_are_bound_locally_and_bad_candidates_are_isolated(caplog):
    calls = []

    def complete(payload):
        calls.append(payload)
        data = json.loads(payload["messages"][1]["content"])
        assert PANTS["id"] not in str(payload)
        assert data["main"] == {"category": "bottom", "name": PANTS["name"]}
        assert data["stock"] == [] and data["request"]
        valid = {
            "title": "街头",
            "reason": "上简下繁",
            "items": {"top": "米白短袖", "footwear": "黑色板鞋"},
        }
        return json.dumps(
            {
                "looks": [
                    valid,
                    {**valid, "items": {"bottom": "替换主单品", "top": "衬衫"}},
                    {**valid, "items": {"footwear": "黑色板鞋"}},
                    {**valid, "items": {"top": "白色短袖", "bag": "不支持的配饰"}},
                    {**valid, "items": {"top": "白色短袖"}, "uri": "private_string"},
                    None,
                ]
            }
        )

    q = Request(mode="free", main=PANTS)
    result = recommend(q, SAMPLES, DeepSeekPlanner(complete))
    assert len(calls) == len(result.looks) == 1
    assert result.looks[0].items[0].model_dump(exclude_none=True) == PANTS
    assert all(x.id.startswith("idea-") for x in result.looks[0].items[1:])
    assert "main_conflict" in caplog.text and "incomplete" in caplog.text
    assert all(x not in caplog.text for x in ("private_string", PANTS["name"], "替换主单品"))


def test_closet_never_uses_invented_stock_and_only_sends_complementary_pieces():
    def complete(payload):
        data = json.loads(payload["messages"][1]["content"])
        assert {x["id"] for x in data["stock"]} == {"W02", "W04"}
        return json.dumps(
            {
                "looks": [
                    {"title": "合规", "reason": "上衣", "ids": ["W02"]},
                    {"title": "重复", "reason": "重复", "ids": ["W02", "W02"]},
                    {"title": "替换", "reason": "下装", "ids": ["W01", "W02"]},
                    {"title": "虚构", "reason": "鞋", "ids": ["W02", "invented"]},
                ]
            }
        )

    result = recommend(Request(mode="closet", main=PANTS), SAMPLES, DeepSeekPlanner(complete))
    assert [[x.id for x in look.items] for look in result.looks] == [[PANTS["id"], "W02"]]


def test_no_main_and_camouflage_exclusion():
    q = Request(mode="free", noCamo=True)
    valid = {
        "title": "休闲",
        "reason": "色彩协调",
        "items": {"top": "米白短袖", "bottom": "蓝色牛仔裤"},
    }
    invalid = {**valid, "items": {"top": "黑色短袖", "bottom": PANTS["name"]}}

    def complete(_):
        return json.dumps({"looks": [valid, invalid]})

    result = recommend(q, [], DeepSeekPlanner(complete))
    assert len(result.looks) == 1
    assert [x.name for x in result.looks[0].items] == ["米白短袖", "蓝色牛仔裤"]
    with pytest.raises(InvalidPlan, match="excluded"):
        recommend(q, [], DeepSeekPlanner(lambda _: json.dumps({"looks": [invalid]})))
