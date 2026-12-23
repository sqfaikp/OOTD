"""Fixed comparisons for both the wardrobe search and model reranking."""

import json

import pytest

from app.deepseek import DeepSeekPlanner
from app.models import Garment, Request
from app.styling import KNIT, recommend


def garment(key, name, category="bottom"):
    return Garment(id=key, name=name, category=category)


def model_results(text, candidates):
    def complete(_):
        return json.dumps(
            {
                "looks": [
                    {"title": title, "reason": "测试", "items": {"bottom": pants}}
                    for title, pants in candidates
                ]
            }
        )

    query = Request(mode="free", text=text, main=KNIT)
    return recommend(query, [], DeepSeekPlanner(complete)).looks


@pytest.mark.parametrize(
    "text,misleading,preferred",
    [
        ("明天面试", "商务通勤", "炭灰西裤"),
        ("下班去跑步", "复古运动", "黑色运动裤"),
        ("周末登山", "户外工装", "卡其工装裤"),
    ],
)
def test_items_outweigh_marketing_titles(text, misleading, preferred):
    looks = model_results(text, [(misleading, "浅灰牛仔裤"), ("简单搭配", preferred)])
    assert looks[0].items[-1].name == preferred


def test_scene_survives_pruning_with_large_inventory():
    stock = [garment(f"casual-{i}", "灰色牛仔裤") for i in range(60)]
    stock.append(garment("smart", "黑色西裤"))
    query = Request(mode="closet", text="面试，只给一套", main=KNIT)
    looks = recommend(query, stock).looks
    assert len(looks) == 1
    assert [item.id for item in looks[0].items] == ["knit", "smart"]


def test_recent_scene_overrides_previous_and_fixed_item_is_not_a_vote():
    main = garment("top", "商务衬衫", "top")
    stock = [garment("smart", "西裤"), garment("sport", "运动裤")]
    text = "上轮需求：上班通勤\n本轮优先：换成运动风"
    looks = recommend(Request(mode="closet", text=text, main=main), stock).looks
    assert looks[0].items[-1].id == "sport"


@pytest.mark.parametrize("text", ["不要运动风", "不穿运动鞋", "不要工装风"])
def test_negative_words_do_not_promote_a_style(text):
    looks = model_results(
        text, [("简约", "浅灰牛仔裤"), ("户外工装" if "工装" in text else "运动", "黑色长裤")]
    )
    assert looks[0].title == "简约"


def test_equally_scored_outfits_vary_clothes_before_repeating_with_other_shoes():
    stock = [garment("a", "长裤"), garment("b", "直筒裤")]
    stock += [garment(f"shoe-{i}", "平底鞋", "footwear") for i in range(55)]

    def ids(text):
        looks = recommend(Request(mode="closet", text=text, main=KNIT), stock).looks
        return [(look.items[1].id, look.items[2].id) for look in looks]

    assert ids("给两套") == [("a", "shoe-0"), ("b", "shoe-0")]
    assert ids("给两套，只换鞋") == [("a", "shoe-0"), ("a", "shoe-1")]
    assert len(set(ids("给六套"))) == 6


@pytest.mark.parametrize(
    "text,title",
    [
        ("明天面试，不穿运动鞋", "简约通勤"),
        ("不要运动风", "城市工装"),
        ("不穿运动鞋但想去面试", "简约通勤"),
        ("不要迷彩想穿运动风", "复古运动"),
        ("周末看展", "日系休闲"),
        ("去跑步", "复古运动"),
    ],
)
def test_rule_templates_use_same_scene_selection(text, title):
    result = recommend(Request(mode="free", text=text, count=1), [])
    assert result.looks[0].title == title


def test_shoe_variety_never_displaces_stronger_candidates():
    stock = [garment("a", "深灰直筒牛仔裤"), garment("b", "长裤")]
    stock += [garment(f"shoe-{i}", "平底鞋", "footwear") for i in range(2)]
    looks = recommend(Request(mode="closet", main=KNIT, count=2), stock).looks
    assert [look.items[1].id for look in looks] == ["a", "a"]


def test_model_shoe_variants_keep_the_best_two_distinct_outfits():
    def complete(_):
        return json.dumps(
            {
                "looks": [
                    {"title": title, "reason": "测试", "items": {"bottom": pants, "footwear": shoe}}
                    for title, pants, shoe in [
                        ("A", "长裤", "平底鞋"),
                        ("B", "长裤", "系带鞋"),
                        ("C", "直筒裤", "平底鞋"),
                    ]
                ]
            }
        )

    q = Request(mode="free", main=KNIT, count=2)
    assert [look.title for look in recommend(q, [], DeepSeekPlanner(complete)).looks] == ["A", "C"]
