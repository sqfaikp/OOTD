import json

import pytest
from fastapi.testclient import TestClient

from app.deepseek import DeepSeekPlanner
from app.main import create_app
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
