import json

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.providers import Providers, chat
from app.web_search import search_evidence


def message(content, status="completed"):
    return {
        "content": content,
        "annotations": [
            {
                "type": "url_citation",
                "url_citation": {"url": "https://weather.example.org/today", "title": "城市天气"},
            }
        ],
        "server_tool_calls": [
            {
                "calls": [
                    {
                        "type": "deepseek_web_search",
                        "status": status,
                        "sources": [
                            {"url": "https://weather.example.org/unrelated", "title": "同站"},
                            {"url": "javascript:alert(1)"},
                            {"url": "https://user@private.example.org/"},
                            {
                                "url": "https://news.example.org/a",
                                "snippet": "hidden",
                                "title": "新闻",
                            },
                        ],
                    }
                ]
            }
        ],
    }


def test_search_metadata_needs_real_completed_calls():
    assert search_evidence(message("text", "failed")) is None
    assert search_evidence({"content": "https://example.org", "server_tool_calls": []}) is None
    evidence = search_evidence(message("text"))
    assert [link.title for link in evidence.sources] == ["城市天气", "新闻"]
    assert "hidden" not in evidence.model_dump_json()


@pytest.mark.parametrize("intent", ["plan", "ask"])
def test_search_keeps_structured_results_and_rejects_unsupported_weather(
    tmp_path, monkeypatch, intent
):
    calls = []
    answer = (
        {"reply": "模拟预报，多云。"}
        if intent == "ask"
        else {"looks": [{"title": "天气通勤", "reason": "多云", "ids": ["W01", "W02"]}]}
    )

    def service(host, path, key, body, timeout):
        calls.append(body)
        content = "```json\n" + json.dumps(answer) + "\n```"
        status = "completed" if len(calls) == 1 else "failed"
        return {"choices": [{"message": message(content, status)}]}

    monkeypatch.setattr("app.providers._post", service)
    providers = Providers(deepseek=lambda body: chat("unused", body))
    with TestClient(create_app(tmp_path / "test.db", providers=providers)) as client:
        token = client.post("/v1/sessions", json={"includeSamples": True}).json()["token"]
        client.headers["Authorization"] = "Bearer " + token
        payload = {
            "confirmed": True,
            "requestId": "weather-check-one",
            "query": {
                "mode": "closet",
                "webSearch": True,
                "intent": intent,
                "text": "杭州今天的天气",
            },
        }
        response = client.post("/v1/ai/outfits", json=payload)
        result = response.json()
        assert response.status_code == 200 and len(result["web"]["sources"]) == 2
        assert len(result["looks"]) == (0 if intent == "ask" else 1)
        assert calls[0]["tools"] == [{"type": "deepseek_web_search"}]
        assert "response_format" not in calls[0] and "localTime" in json.loads(
            calls[0]["messages"][1]["content"]
        )
        assert "hidden" not in response.text
        payload["requestId"] = "weather-check-two"
        missing = client.post("/v1/ai/outfits", json=payload)
        assert missing.status_code == 502 and "未取得可核实" in missing.json()["detail"]
        assert len(calls) == 2
