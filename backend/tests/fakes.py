import base64
import json
from pathlib import Path

from app.models import WebEvidence, WebSource
from app.providers import JPEG, Providers
from app.web_search import WebCompletion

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
        if q["request"] == "根据杭州明天的天气，从衣橱推荐一套":
            assert body["tools"] == [{"type": "deepseek_web_search"}]
            assert "response_format" not in body and q["stock"]
            calls.append("search")
            return WebCompletion(
                json.dumps(
                    {
                        "looks": [
                            {
                                "title": "模拟天气搭配",
                                "reason": "模拟预报，多云。",
                                "ids": ["W02", "W01"],
                            }
                        ]
                    }
                ),
                WebEvidence(
                    checkedAt="2026-12-20T10:00:00+00:00",
                    sources=[
                        WebSource(title="模拟天气来源", url="https://weather.example.org/forecast")
                    ],
                ),
            )
        assert "tools" not in body
        if q["request"] == "为什么选这条裤子？":
            calls.append("ask")
            assert "烟灰色锥形裤" in q["current"] and len(q["history"]) == 1
            return json.dumps({"reply": "烟灰色和针织衫的灰色相呼应。"})
        if q["request"] == "刚才说的颜色适合上班吗？":
            calls.append("ask")
            assert q["history"][-1]["assistant"] == "烟灰色和针织衫的灰色相呼应。"
            return json.dumps({"reply": "烟灰色适合通勤。"})
        calls.append("plan")
        if q["stock"]:
            return json.dumps(
                {"looks": [{"title": "衣橱测试", "ids": ["W01"], "reason": "搭配水洗牛仔裤。"}]}
            )
        return json.dumps(
            {
                "looks": [
                    {
                        "title": "模拟通勤",
                        "reason": "低饱和度配色。",
                        "items": {"bottom": "烟灰色锥形裤", "footwear": "白色低帮鞋"},
                    },
                    {
                        "title": "模拟休闲",
                        "reason": "浅色下装。",
                        "items": {"bottom": "米白宽腿裤", "footwear": "白色低帮鞋"},
                    },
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
