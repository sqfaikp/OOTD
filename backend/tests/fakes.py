import base64
import json
from pathlib import Path

from app.providers import JPEG, Providers

ASSETS = Path(__file__).resolve().parents[2] / "mobile/assets"


def image(name="knit"):
    return JPEG + base64.b64encode((ASSETS / (name + ".jpg")).read_bytes()).decode()


def simulated():
    calls = []

    def complete(body):
        data = body["messages"][1]["content"]
        if isinstance(data, list):
            calls.append("identify")
            assert data[1]["image_url"]["url"].startswith(JPEG)
            return json.dumps(
                {"name": "灰色罗纹针织衫", "category": "top", "details": "亨利领，双扣，竖向纹理。"}
            )
        q = json.loads(data)
        if q["request"] == "为什么选这条裤子？":
            calls.append("ask")
            assert "烟灰色锥形裤" in q["current"] and len(q["history"]) == 1
            return json.dumps({"reply": "烟灰色和针织衫的灰色相呼应。"})
        if q["request"] == "刚才说的颜色适合上班吗？":
            calls.append("ask")
            assert q["history"][-1]["assistant"] == "烟灰色和针织衫的灰色相呼应。"
            return json.dumps({"reply": "烟灰色适合通勤。"})
        calls.append("plan")
        main = q["main"]["id"]
        if q["stock"]:
            return json.dumps(
                {
                    "looks": [
                        {"title": "衣橱测试", "ids": [main, "W01"], "reason": "搭配水洗牛仔裤。"}
                    ]
                }
            )
        return json.dumps(
            {
                "extra": [
                    {
                        "id": "n1",
                        "category": "bottom",
                        "name": "烟灰色锥形裤",
                        "keyword": "烟灰 锥形裤",
                    },
                    {"id": "n2", "category": "bottom", "name": "米白宽腿裤"},
                    {"id": "n3", "category": "footwear", "name": "白色低帮鞋"},
                ],
                "looks": [
                    {"title": "模拟通勤", "reason": "低饱和度配色。", "ids": [main, "n1", "n3"]},
                    {"title": "模拟休闲", "reason": "浅色下装。", "ids": [main, "n2", "n3"]},
                ],
            }
        )

    def render(body):
        calls.append("render")
        assert body["image"] and body["image"][0].startswith(JPEG)
        if "红色测试上衣" in body["prompt"]:
            # Echo the first processed reference so the browser can inspect its pixels.
            assert "图1主单品上衣：红色测试上衣" in body["prompt"]
            return body["image"][0]
        return image("look1")

    return Providers(complete, render), calls
