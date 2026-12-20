"""A separate manual experiment, with no provider calls during pytest or app startup."""

import argparse
import json
import os
import tempfile
import time
from http.client import HTTPSConnection
from pathlib import Path

from fastapi.testclient import TestClient

from app.deepseek import DeepSeekPlanner
from app.main import create_app

MAIN = {"id": "rain-shell", "category": "outerwear", "name": "鼠尾草绿短款防雨夹克"}
STOCK = [
    ("item-A", "top", "象牙白牛津纺长袖衬衫"),
    ("item-B", "top", "深灰纯色薄针织长袖"),
    ("item-C", "top", "橙色大印花短袖"),
    ("item-D", "bottom", "炭灰九分直筒西裤"),
    ("item-E", "bottom", "海军蓝直筒长裤"),
    ("item-F", "bottom", "卡其色工装短裤"),
    ("item-G", "footwear", "棕色麂皮便鞋，不耐水"),
    ("item-H", "footwear", "黑色防水防滑平底鞋"),
    ("item-I", "footwear", "白色透气网面跑鞋"),
]
PROMPT = (
    "明天 17°C 有小雨，早上步行 25 分钟去见客户，下午逛美术馆。"
    "固定防雨夹克，给两套不同的穿法，每套都要有长袖内搭、非短裤的下装和防水防滑鞋。"
    "不要大印花、麂皮、跑鞋。两套的内搭和下装都要换，分别说明取舍。"
)


class OneCall:
    def __init__(self):
        self.calls = 0
        self.metrics = {}

    def __call__(self, payload: dict) -> str:
        if self.calls:
            raise RuntimeError("Second provider call blocked")
        key = os.environ.get("DEEPSEEK_API_KEY")
        if not key:
            raise RuntimeError("Missing DEEPSEEK_API_KEY")
        self.calls += 1
        start = time.monotonic()
        conn = HTTPSConnection("api.deepseek.com", timeout=55)
        try:
            conn.request(
                "POST",
                "/chat/completions",
                json.dumps(payload).encode(),
                {"Authorization": "Bearer " + key, "Content-Type": "application/json"},
            )
            response = conn.getresponse()
            if response.status != 200:
                raise RuntimeError(f"DeepSeek returned HTTP {response.status}. No retry.")
            result = json.loads(response.read())
            self.metrics = {
                "model": result["model"],
                "elapsed_ms": round((time.monotonic() - start) * 1000),
                "usage": result.get("usage", {}),
            }
            return result["choices"][0]["message"]["content"]
        finally:
            conn.close()


def run(complete):
    with (
        tempfile.TemporaryDirectory() as temp,
        TestClient(create_app(Path(temp) / "live.sqlite3", DeepSeekPlanner(complete))) as client,
    ):
        response = client.post("/v1/sessions", json={})
        response.raise_for_status()
        headers = {"Authorization": "Bearer " + response.json()["token"]}
        for key, category, name in STOCK:
            client.post(
                "/v1/garments",
                headers=headers,
                json={"id": key, "category": category, "name": name},
            ).raise_for_status()
        res = client.post(
            "/v1/outfits", headers=headers, json={"main": MAIN, "text": PROMPT, "mode": "closet"}
        )
        res.raise_for_status()
        looks = res.json()["looks"]
        assert len(client.get("/v1/garments", headers=headers).json()) == len(STOCK)
    ids = [{item["id"] for item in look["items"]} for look in looks]
    checks = {
        "two_looks": len(looks) == 2,
        "fixed_shell_and_waterproof_shoes": len(looks) == 2
        and all({"rain-shell", "item-H"} <= row for row in ids),
        "different_long_sleeves_and_trousers": len(looks) == 2
        and set.union(*ids) == {"rain-shell", "item-A", "item-B", "item-D", "item-E", "item-H"}
        and all(len(row) == 4 for row in ids),
    }
    return {"looks": looks, "checks": checks}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--live", action="store_true", help="Make one billable DeepSeek request")
    if not parser.parse_args().live:
        parser.error("Disabled by default. Explicit --live required.")
    complete = OneCall()
    result = run(complete)
    print(
        json.dumps(
            {"calls": complete.calls, **complete.metrics, **result}, ensure_ascii=False, indent=2
        )
    )
    if not all(result["checks"].values()):
        raise SystemExit("The model did not satisfy all constraints. No retries.")
