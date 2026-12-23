import json

import pytest

from app.category_limits import ALL, category_limits
from app.deepseek import DeepSeekPlanner
from app.models import Garment, Request
from app.styling import KNIT, SAMPLES, InvalidPlan, recommend

SHOES = Garment(id="item-shoes", category="footwear", name="白色板鞋")
STOCK = [*SAMPLES, SHOES]
PANTS_ONLY = "只给一套，不要迷彩，只搭配一条裤子"


@pytest.mark.parametrize("mode", ["free", "closet"])
@pytest.mark.parametrize(
    "text,expected",
    [
        (PANTS_ONLY, {"top", "bottom"}),
        ("只帮我配一条裤子不要外套", {"top", "bottom"}),
        ("仅搭配下装", {"top", "bottom"}),
        ("只配条裤子就行", {"top", "bottom"}),
        ("只选下装和鞋履", {"top", "bottom", "footwear"}),
        ("禁止外套和鞋子", {"top", "bottom"}),
        ("不要鞋，不要外套", {"top", "bottom"}),
        ("只搭裤子、外套", {"top", "bottom", "outerwear"}),
    ],
)
def test_rules_respect_categories(mode, text, expected):
    result = recommend(Request(mode=mode, main=KNIT, text=text), STOCK)
    assert result.looks
    for look in result.looks:
        assert {x.category for x in look.items} == expected
        assert KNIT.id in {x.id for x in look.items}
        if "footwear" not in expected:
            assert "鞋" not in look.reason


@pytest.mark.parametrize(
    "text",
    [
        "只给一套",
        "第二套只换裤子",
        "不要皮鞋",
        "不要外套太长",
        "只要裤子合适就行",
        "上轮需求：只配裤子\n本轮优先：鞋也要",
        "不只配裤子",
        "只要鞋或外套",
    ],
)
def test_avoid_false_positives(text):
    limits = category_limits(Request(mode="closet", text=text, main=KNIT))
    assert not limits.exact and limits.allowed == ALL


def test_closet_filters_before_call_and_rejects_invented_layers():
    def complete(body):
        data = json.loads(body["messages"][1]["content"])
        assert [x["id"] for x in data["stock"]] == ["W01"]
        assert data["count"] == 1
        assert "只能" in body["messages"][0]["content"]
        return json.dumps(
            {
                "looks": [
                    {"title": "违规", "reason": "多加夹克", "ids": ["W01", "W04"]},
                    {"title": "正确", "reason": "只配裤子", "ids": ["W01"]},
                ]
            }
        )

    q = Request(mode="closet", text=PANTS_ONLY, main=KNIT)
    result = recommend(q, STOCK, DeepSeekPlanner(complete))
    assert [[x.id for x in look.items] for look in result.looks] == [["knit", "W01"]]


def test_free_rejects_extra_categories_and_missing_required_items():
    def complete(body):
        system = body["messages"][0]["content"]
        assert "补齐上衣、下装和鞋履" not in system
        return json.dumps(
            {
                "looks": [
                    {
                        "title": "多加",
                        "reason": "夹克",
                        "items": {"bottom": "西裤", "outerwear": "夹克"},
                    },
                    {"title": "漏掉", "reason": "无鞋", "items": {"bottom": "西裤"}},
                ]
            }
        )

    q = Request(mode="free", text="只配裤子和鞋子", main=KNIT)
    with pytest.raises(InvalidPlan, match="category"):
        recommend(q, STOCK, DeepSeekPlanner(complete))


def test_conflict_and_missing_inventory_do_not_charge():
    def unexpected(*args):
        pytest.fail("Impossible outfit reached provider")

    q = Request(mode="closet", main=KNIT, text="只配裤子和鞋")
    assert not recommend(q, SAMPLES, unexpected).looks
    assert not recommend(Request(mode="closet", main=KNIT, text="只配鞋"), STOCK, unexpected).looks
    with pytest.raises(ValueError, match="冲突"):
        recommend(Request(mode="free", main=KNIT, text="不要上衣"), STOCK, unexpected)


def test_questions_do_not_override_main_and_anchor_can_be_bottom():
    q = Request(mode="free", main=KNIT, text="不要上衣，合适吗？", intent="ask")
    assert category_limits(q).allowed == ALL
    result = recommend(Request(mode="closet", main=SAMPLES[0], text="只搭一件上衣"), STOCK)
    assert [[i.id for i in look.items] for look in result.looks] == [["W02", "W01"]]
