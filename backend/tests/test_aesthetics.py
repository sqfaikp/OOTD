import json

import pytest

from app.aesthetics import RULES, assess, planner_guide
from app.deepseek import DeepSeekPlanner
from app.models import Garment, Request
from app.providers import TryOn, seedream_body
from app.styling import InvalidPlan, recommend, rules


def garment(category, name, key=None):
    return Garment(id=key or category, category=category, name=name)


def pieces(top, pants, shoes=None, outer=None):
    return [
        garment(k, v)
        for k, v in (("top", top), ("bottom", pants), ("footwear", shoes), ("outerwear", outer))
        if v
    ]


def test_original_rules_covered_once_and_wear_does_not_affect_rank():
    assert sorted(i for r in RULES.values() for i in r.sources) == list(range(1, 11))
    assert len(RULES) == 7 and RULES["wear"].weight == 0
    assert all(planner_guide().count(rule.guide) == 1 for rule in RULES.values())


def test_palette_and_proportions_each_contribute_once():
    a = assess(pieces("浅灰合身短款针织衫", "深灰高腰阔腿牛仔裤", "浅灰运动鞋"))
    assert a.points["palette"] == RULES["palette"].weight
    assert "同色深浅" in a.highlights and "色彩呼应" not in a.highlights
    assert a.points["proportion"] == RULES["proportion"].weight
    assert "材质对比" in a.highlights
    assert "wear" not in a.points


def test_color_quantity_and_explicit_request():
    colors = pieces("亮蓝短袖", "绿色长裤", "黑色鞋", "正红夹克")
    assert assess(colors).points["palette"] < 0
    assert assess(colors, "大胆撞色").score > assess(colors).score
    assert assess(pieces("上衣", "裤子")).points == {}


def test_main_details_can_drive_focus_without_inventing_a_new_garment():
    quiet = pieces("白色短袖", "我的下装")
    loud = pieces("大印花短袖", "我的下装")
    assert assess(quiet, main_id="bottom", details="黑灰迷彩").points["focus"] > 0
    assert assess(loud, main_id="bottom", details="黑灰迷彩").points["focus"] < 0


def test_footwear_changes_with_style_and_uses_later_inventory():
    main = garment("bottom", "黑色宽松工装裤")
    stock = [
        garment("top", "纯白合身短袖"),
        garment("footwear", "黑色薄底德训鞋", "light"),
        garment("footwear", "黑色厚底靴", "heavy"),
    ]

    def first(text):
        q = Request(mode="closet", main=main, text=text)
        return recommend(q, stock, rules).looks[0]

    assert first("工装风").items[-1].id == "heavy"
    assert first("极简").items[-1].id == "light"
    assert "轻重反差" in first("极简").advice.highlights


def test_wardrobe_ranks_beyond_six_and_retains_only_existing_items():
    main = garment("bottom", "黑灰迷彩工装长裤")
    stock = [garment("top", "亮蓝大印花短袖", f"top-{n}") for n in range(55)]
    stock.append(garment("top", "纯白重磅短袖", "late"))
    q = Request(mode="closet", main=main)
    looks = recommend(q, stock, rules).looks
    assert len(looks) == 6 and looks[0].items[0].id == "late"
    assert "突出主图案" in looks[0].advice.highlights
    assert all("鞋" not in look.advice.tip and len(look.items) == 2 for look in looks)
    assert recommend(q, stock[:1], rules).looks[0].items[0].id == "top-0"
    assert not recommend(q, [], rules).looks


def test_style_coherence_and_intentional_mix():
    mixed = pieces("运动卫衣", "工装裤", "乐福鞋")
    assert assess(mixed).points["style"] < 0
    assert "style" not in assess(mixed, "刻意混搭").points
    assert assess(pieces("工装衬衫", "工装裤")).points["style"] > 0


def test_planner_validates_all_then_deduplicates_and_selects_best_three():
    main = garment("bottom", "黑灰迷彩宽松工装长裤")
    names = ["亮蓝大印花短袖", "荧光绿短袖", "蓝色上衣", "纯白合身短袖"]
    data = {
        "looks": [
            {"items": {"top": names[i - 1]}, "title": str(i), "reason": "参考"}
            for i in (1, 1, 2, 3, 4)
        ],
    }
    calls = []

    def complete(body):
        calls.append(body)
        return json.dumps(data)

    q = Request(mode="free", main=main)
    result = recommend(q, [], DeepSeekPlanner(complete))
    assert len(calls) == 1 and planner_guide() in calls[0]["messages"][0]["content"]
    assert len(result.looks) == 3 and result.looks[0].title == "4"
    assert len({look.title for look in result.looks}) == 3
    data["looks"][-1]["items"] = {"bottom": "替换原裤子", "top": "白色上衣"}
    filtered = recommend(q, [], DeepSeekPlanner(complete))
    assert {look.title for look in filtered.looks} == {"1", "2", "3"}
    data["looks"] = data["looks"][-1:]
    with pytest.raises(InvalidPlan):
        recommend(q, [], DeepSeekPlanner(complete))


def test_seedream_recomputes_wear_from_selected_pieces_and_preserves_model_profile():
    items = pieces("黑色纯棉短袖", "束脚迷彩裤", outer="短夹克")
    payload = TryOn(
        confirmed=True,
        requestId="test-style-123",
        mode="free",
        items=[i.model_dump() for i in items],
    )
    prompt = seedream_body(payload, [])["prompt"]
    assert assess(items).tip in prompt
    assert "敞开" in prompt and "脚踝处自然收拢" in prompt and "鞋面" not in prompt
    assert all(t in prompt for t in ("约25岁", "175–180厘米", "身材匀称", "保留参考单品"))
