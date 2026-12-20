import json
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.providers import ProviderFailure, Providers, chat, render
from app.styling import KNIT, SAMPLES
from tests.fakes import image, simulated


def paid(**values):
    return {"confirmed": True, "requestId": "unique-action-1234", **values}


@pytest.fixture
def service(tmp_path):
    def start(providers):
        return TestClient(create_app(tmp_path / "app.db", providers=providers))

    return start


def sign_in(client):
    token = client.post("/v1/sessions", json={"includeSamples": True}).json()["token"]
    client.headers.update({"Authorization": "Bearer " + token})


def test_count_control_and_chat_context(service):
    sent = []

    def complete(body):
        sent.append(body)
        if len(sent) == 2:
            return json.dumps({"reply": "这条裤子适合通勤。"})
        return simulated()[0].deepseek(body)

    with service(Providers(deepseek=complete)) as c:
        sign_in(c)
        q = {"mode": "free", "main": KNIT.model_dump(), "text": "只生成一套通勤搭配"}
        first = c.post("/v1/ai/outfits", json=paid(query=q)).json()
        assert len(first["looks"]) == 1
        assert "只生成1套" in sent[0]["messages"][0]["content"]
        assert "三至五套" not in sent[0]["messages"][0]["content"]
        history = [{"user": q["text"], "assistant": first["looks"][0]["reason"]}]
        question = dict(
            q, intent="ask", text="这条裤子合适吗？", history=history, current="当前第1套 通勤"
        )
        result = c.post(
            "/v1/ai/outfits", json=paid(query=question, requestId="second-question")
        ).json()
        assert result["looks"] == [] and result["reply"] == "这条裤子适合通勤。"
        context = json.loads(sent[1]["messages"][1]["content"])
        assert context["history"] == history and context["current"] == question["current"]
        assert context["request"] == question["text"]
        for invalid in ({"history": history * 7}, {"count": 0}, {"count": 7}):
            assert c.post("/v1/ai/outfits", json=paid(query=q | invalid)).status_code == 422
        assert len(sent) == 2
        for mode in ("free", "closet"):
            for text, count in (
                ("给我 1 套", 1),
                ("改成两套", 2),
                ("第一套为什么好看", 3 if mode == "free" else 4),
            ):
                looks = c.post("/v1/outfits", json={"mode": mode, "text": text}).json()["looks"]
                assert len(looks) == count


def test_disabled_by_default(service, monkeypatch):
    monkeypatch.setenv("DEEPSEEK_API_KEY", "test")
    monkeypatch.setenv("ARK_API_KEY", "test")
    monkeypatch.delenv("OOTD_ENABLE_AI", raising=False)
    with service(Providers.environment()) as client:
        sign_in(client)
        assert client.get("/v1/capabilities").json() == {"deepseek": False, "seedream": False}
        assert client.post("/v1/garments/identify", json=paid(image=image())).status_code == 503
        assert client.post("/v1/ai/outfits", json=paid(query={"mode": "free"})).status_code == 503
        assert client.post("/v1/outfits", json={"mode": "free"}).json()["provider"] == "rules"


@pytest.mark.parametrize(
    "override",
    [
        {"confirmed": False},
        {"confirmed": 1},
        {"image": "https://example.org/a.jpg"},
        {"image": "data:image/jpeg;base64,YWJj"},
        {"requestId": "x"},
    ],
)
def test_reject_before_provider(service, override):
    providers, calls = simulated()
    with service(providers) as c:
        payload = {**paid(image=image()), **override}
        assert c.post("/v1/garments/identify", json=paid(image=image())).status_code == 401
        sign_in(c)
        response = c.post("/v1/garments/identify", json=payload)
        assert response.status_code == 422
        assert "base64" not in response.text
        assert not calls


def test_deepseek_unlimited_but_deduplicated_across_restart(service):
    providers, calls = simulated()
    with service(providers) as c:
        sign_in(c)
        payload = paid(image=image())
        with ThreadPoolExecutor(max_workers=3) as executor:
            codes = list(
                executor.map(
                    lambda _: c.post("/v1/garments/identify", json=payload).status_code, range(3)
                )
            )
        assert sorted(codes) == [200, 429, 429]
        auth = c.headers["Authorization"]
    with service(providers) as c:
        c.headers["Authorization"] = auth
        assert c.post("/v1/garments/identify", json=payload).status_code == 429
        for i in range(12):
            q = {"mode": "free", "main": KNIT.model_dump()}
            request = paid(query=q, requestId=f"new-deepseek-{i}")
            assert c.post("/v1/ai/outfits", json=request).status_code == 200
        assert calls == ["identify"] + ["plan"] * 12


def test_free_recommendation_keeps_main_and_never_sees_inventory(service):
    seen = []

    def complete(body):
        seen.append(json.loads(body["messages"][1]["content"]))
        return simulated()[0].deepseek(body)

    with service(Providers(deepseek=complete)) as c:
        sign_in(c)
        main = KNIT.model_dump()
        result = c.post(
            "/v1/ai/outfits", json=paid(query={"mode": "free", "main": main, "mainDetails": "双扣"})
        ).json()
        assert result["provider"] == "deepseek"
        assert seen[0]["stock"] == [] and seen[0]["mainDetails"] == "双扣"
        for look in result["looks"]:
            assert look["items"][0] == main
            assert look["items"][1]["id"].startswith("idea-")
        assert len(c.get("/v1/garments").json()) == 4


def test_failed_candidates_explain_the_problem_without_retries_or_model_text(service):
    calls = []

    def complete(body):
        calls.append(body)
        return json.dumps(
            {
                "looks": [
                    {
                        "title": "private",
                        "reason": "private",
                        "items": {"top": "private", "bottom": "private"},
                    }
                ]
            }
        )

    with service(Providers(deepseek=complete)) as client:
        sign_in(client)
        main = {"id": "photo-test", "category": "bottom", "name": "黑灰迷彩抽绳工装长裤"}
        payload = paid(query={"mode": "free", "main": main})
        response = client.post("/v1/ai/outfits", json=payload)
        assert response.status_code == 502
        assert "主单品冲突" in response.json()["detail"] and "private" not in response.text
        assert len(calls) == 1


def test_seedream_receives_only_selected_references(service):
    bodies = []

    def generate(body):
        bodies.append(body)
        return image("look0")

    with service(Providers(seedream=generate)) as c:
        sign_in(c)
        main = {**KNIT.model_dump(), "image": image()}
        part = SAMPLES[0].model_dump()
        payload = paid(items=[part, main], mode="closet", mainId="knit")
        for invalid in [
            [{**part, "id": "item-unknown"}, main],
            [{**part, "category": "top"}, main],
            [part, {**main, "image": "file:///test.jpg"}],
        ]:
            assert c.post("/v1/try-ons", json={**payload, "items": invalid}).status_code == 422
        response = c.post("/v1/try-ons", json=payload)
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert c.post("/v1/try-ons", json=payload).status_code == 429
        assert len(bodies) == 1 and len(bodies[0]["image"]) == 1
        assert "图1主单品" in bodies[0]["prompt"]
        assert "sequential_image_generation" not in bodies[0]
        assert bodies[0]["response_format"] == "b64_json"
        assert "迷彩" not in bodies[0]["prompt"]


def test_try_on_profile_only_affects_the_confirmed_request(service):
    prompts = []

    def generate(body):
        prompts.append(body["prompt"])
        return image("look0")

    with service(Providers(seedream=generate)) as client:
        sign_in(client)
        payload = paid(mode="free", items=[KNIT.model_dump(), SAMPLES[0].model_dump()])
        for invalid in [
            {"budget": 300},
            {"heightCm": 0},
            {"weightKg": -1},
            {"age": 17},
            {"age": True},
            {"age": 20.1},
            {"weightKg": 65.12},
            {"bodyType": "自定义指令"},
        ]:
            response = client.post("/v1/try-ons", json=payload | {"profile": invalid})
            assert response.status_code == 422
        assert not prompts
        profile = {"heightCm": 169, "weightKg": 68.5, "age": 36, "bodyType": "健壮"}
        for i, values in enumerate([profile, {"heightCm": 161.5}, {}, None]):
            request = payload | {"profile": values, "requestId": f"test-profile-{i}"}
            assert client.post("/v1/try-ons", json=request).status_code == 200
        assert all(
            text in prompts[0] for text in ("身高169厘米", "体重68.5公斤", "约36岁", "体型健壮")
        )
        assert "身高161.5厘米" in prompts[1] and "健壮" not in prompts[1]
        for prompt in prompts[:2]:
            assert all(text not in prompt for text in ("约25岁", "175–180厘米", "身材匀称"))
        assert prompts[2] == prompts[3] and "身材匀称" in prompts[3]


def test_no_retry_or_error_leak(service):
    calls = []

    def fail(_):
        calls.append(1)
        raise ProviderFailure("test-sensitive-provider-data")

    with service(Providers(deepseek=fail)) as c:
        sign_in(c)
        payload = paid(image=image())
        r = c.post("/v1/garments/identify", json=payload)
        assert r.status_code == 502 and "sensitive" not in r.text
        assert c.post("/v1/garments/identify", json=payload).status_code == 429
        assert len(calls) == 1


def test_provider_response_validation(monkeypatch):
    monkeypatch.setattr("app.providers._post", lambda *_: {"data": [{"b64_json": "YWJj"}]})
    with pytest.raises(ProviderFailure):
        render("unused", {})
    with pytest.raises(ProviderFailure):
        chat("unused", {})


def test_network_denial_is_actionable_and_releases_unsent_id(service, monkeypatch):
    from unittest.mock import Mock

    conn = Mock()
    conn.connect.side_effect = PermissionError("sensitive network details")
    monkeypatch.setattr("app.providers.HTTPSConnection", lambda *a, **kw: conn)
    services = Providers(deepseek=lambda body: chat("unused", body))
    with service(services) as c:
        sign_in(c)
        payload = paid(image=image())
        result = c.post("/v1/garments/identify", json=payload)
        assert result.status_code == 502 and "请求未发出" in result.json()["detail"]
        assert "sensitive" not in result.text
        conn.request.assert_not_called()
        conn.connect.side_effect = None
        conn.getresponse.return_value.status = 401
        denied = c.post("/v1/garments/identify", json=payload)
        assert denied.status_code == 502 and "密钥" in denied.json()["detail"]
        assert c.post("/v1/garments/identify", json=payload).status_code == 429
        conn.request.assert_called_once()


def test_timeout_after_send_preserves_duplicate_protection(service, monkeypatch):
    from unittest.mock import Mock

    conn = Mock()
    conn.getresponse.side_effect = TimeoutError()
    monkeypatch.setattr("app.providers.HTTPSConnection", lambda *a, **kw: conn)
    with service(Providers(seedream=lambda body: render("unused", body))) as c:
        sign_in(c)
        payload = paid(mode="free", items=[KNIT.model_dump(), SAMPLES[0].model_dump()])
        result = c.post("/v1/try-ons", json=payload)
        assert result.status_code == 502 and "可能已计费" in result.json()["detail"]
        assert c.post("/v1/try-ons", json=payload).status_code == 429
        conn.request.assert_called_once()


def test_seedream_accepts_new_requests_without_daily_limit(service):
    services, calls = simulated()
    with service(services) as c:
        sign_in(c)
        payload = paid(
            mode="free", items=[{**KNIT.model_dump(), "image": image()}, SAMPLES[0].model_dump()]
        )
        for i in range(12):
            payload["requestId"] = f"new-seedream-{i}"
            assert c.post("/v1/try-ons", json=payload).status_code == 200
        duplicate = c.post("/v1/try-ons", json=payload)
        assert duplicate.status_code == 429 and "已提交" in duplicate.json()["detail"]
        assert calls == ["render"] * 12


@pytest.mark.parametrize(
    "status,code,detail",
    [
        (429, "SetLimitExceeded", "用量设置"),
        (200, "ModelNotOpen", "未开通"),
        (403, "QuotaExceeded", "额度不足"),
    ],
)
def test_ark_error_is_not_a_local_limit(service, monkeypatch, status, code, detail):
    from unittest.mock import Mock

    conn = Mock()
    err = {"error": {"code": code, "message": "sensitive text"}}
    conn.getresponse.return_value.status = status
    conn.getresponse.return_value.read.return_value = json.dumps(
        {"data": [err]} if status == 200 else err
    ).encode()
    monkeypatch.setattr("app.providers.connect", lambda *_: conn)
    with service(Providers(seedream=lambda body: render("unused", body))) as c:
        sign_in(c)
        result = c.post(
            "/v1/try-ons",
            json=paid(mode="free", items=[KNIT.model_dump(), SAMPLES[0].model_dump()]),
        )
        assert result.status_code == 502 and detail in result.json()["detail"]
        assert "sensitive" not in result.text
        conn.request.assert_called_once()
