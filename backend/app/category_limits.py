"""Explicit category instructions for the current recommendation, not item edits."""

import re
from dataclasses import dataclass
from typing import get_args

from .models import Category, Request

ALL = frozenset(get_args(Category))
NAMES = {
    "上衣": "top",
    "上装": "top",
    "内搭": "top",
    "裤子": "bottom",
    "裤装": "bottom",
    "下装": "bottom",
    "裤": "bottom",
    "外套": "outerwear",
    "外搭": "outerwear",
    "鞋子": "footwear",
    "鞋履": "footwear",
    "鞋": "footwear",
}
# Do not turn a style exclusion (e.g. 不要皮鞋) into a ban on the whole category.
ITEM = r"(?:[一1]?[件条双个])?(?:" + "|".join(NAMES) + ")"
DIRECTIVE = re.compile(
    r"(?P<only>(?<![不非])(?:只|仅)(?:帮我|给我)?(?:搭配|搭|配|选|要|推荐|需要|保留))"
    r"|(?:不要|不想要|不需要|不用|禁止|不穿|不加|不带|去掉|排除|别加)(?:再)?(?:搭配|搭|推荐|加|穿|选|配)?"
)
GROUP = re.compile(
    rf"({ITEM}(?:(?:和|与|及|、|还有|以及|或|\+){ITEM})*)"
    r"(?=就好|即可|就行|就够|不要|不需要|不加|不穿|[，,。！？!?；;、]|$)"
)


@dataclass(frozen=True)
class CategoryLimits:
    allowed: frozenset[str] = ALL
    exact: bool = False

    def feasible(self, available: set[str]) -> bool:
        options = self.allowed & available
        if self.exact and options != self.allowed:
            return False
        return "bottom" in options and bool(options & {"top", "outerwear"})

    def accepts(self, categories: set[str]) -> bool:
        return categories == self.allowed if self.exact else categories <= self.allowed


def category_limits(q: Request) -> CategoryLimits:
    if q.intent == "ask":
        return CategoryLimits()
    text = re.sub(r"\s+", "", q.text.split("本轮优先：")[-1])
    only: set[str] = set()
    excluded: set[str] = set()
    for action in DIRECTIVE.finditer(text):
        group = GROUP.match(text, action.end())
        if not group:
            continue
        if action["only"] and "或" in group[1]:
            continue  # Alternatives are not a request for one of each.
        target = only if action["only"] else excluded
        target.update(category for word, category in NAMES.items() if word in group[1])

    if (q.main and q.main.category in excluded) or only & excluded:
        raise ValueError("主单品或所需品类与排除条件冲突")
    if only:
        if q.main:
            only.add(q.main.category)
        return CategoryLimits(frozenset(only), exact=True)
    return CategoryLimits(ALL - excluded)
