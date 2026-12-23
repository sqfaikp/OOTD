"""Deterministic recommendations and provider-independent inventory checks."""

import re
from heapq import nlargest
from typing import Protocol

from .aesthetics import assess, rank, requested_scene, scene_priority, vary_clothes
from .category_limits import ALL, category_limits
from .models import Garment, Item, Look, Request, Result

SAMPLES = [
    Garment(id="W01", name="深蓝水洗直筒牛仔裤", category="bottom"),
    Garment(id="W02", name="亮蓝圆领短袖 T 恤", category="top"),
    Garment(id="W03", name="浅灰米色水墨迷彩工装裤", category="bottom"),
    Garment(id="W04", name="灰褐色水洗短夹克", category="outerwear"),
]
KNIT = Garment(id="knit", name="灰色亨利领针织衫", category="top")
STYLES = [
    ("城市工装", "橄榄绿工装裤", "深棕短靴"),
    ("日系休闲", "水洗蓝牛仔裤", "米白帆布鞋"),
    ("简约通勤", "黑色直筒西裤", "黑色乐福鞋"),
    ("复古运动", "藏青运动裤", "银灰运动鞋"),
]


class InvalidPlan(ValueError):
    """The provider returned a combination outside the allowed catalog."""


class StaleInventory(ValueError):
    """The client referenced a garment that is no longer in this wardrobe."""


def requested_count(text: str) -> int | None:
    # Only read the latest instruction. 第一套 / 这一套 refer to a look by position.
    digits = "一二三四五六"
    matches = re.findall(
        r"(?<![第这那上下一另每哪\d])([1-6一二两三四五六])套",
        re.sub(r"\s+", "", text.split("本轮优先：")[-1]),
    )
    if not matches:
        return None
    n = matches[-1].replace("两", "二")
    return int(n) if n.isdigit() else digits.index(n) + 1


class Planner(Protocol):
    def __call__(self, query: Request, inventory: list[Garment]) -> Result: ...


def as_item(garment: Garment) -> Item:
    return Item(**garment.model_dump())


def inspiration(q: Request) -> list[Look]:
    limits = category_limits(q)
    jacket = Garment(id="basic-jacket", category="outerwear", name="灰褐色短夹克")
    main = q.main or (KNIT if "top" in limits.allowed else jacket)
    order = [0, 1, 2]
    scene = requested_scene(q.text)
    if scene == "sport":
        order = [3, 1, 0]
    elif scene == "smart":
        order = [2, 1, 0]
    elif scene in {"casual", "outing"}:
        order = [1, 0, 2]
    if q.count and q.count > 3:
        order.extend(i for i in range(len(STYLES)) if i not in order)
    looks = []
    for i in order:
        title, pants, shoes = STYLES[i]
        parts = [as_item(main)]
        if main.category == "bottom":
            # Suggestions are not wardrobe records, even when similar stock exists.
            name = ("纯白合身重磅棉短袖", "水洗黑短款卫衣", "浅灰牛津纺衬衫", "炭灰运动短袖")[i]
            parts.append(Item(id=f"basic-top-{i}", name=name, category="top", keyword=name))
        elif main.category != "top":
            parts.append(as_item(SAMPLES[1] if i == 1 else KNIT))
        if main.category != "bottom":
            parts.append(
                Item(id=f"p{i}", name=pants, category="bottom", keyword=pants + " 宽松直筒")
            )
        if main.category != "footwear":
            parts.append(Item(id=f"s{i}", name=shoes, category="footwear"))
        if (
            main.category != "outerwear"
            and "outerwear" in limits.allowed
            and (limits.exact or "top" not in limits.allowed)
        ):
            parts.append(as_item(jacket))
        parts = [x for x in parts if x.category in limits.allowed]
        reason = (
            "围绕"
            + main.name
            + "，用"
            + "和".join(x.name for x in parts[1:])
            + "搭出"
            + title
            + "感。"
        )
        looks.append(Look(title=title, reason=reason, items=parts))
    return looks


def closet(q: Request, stock: list[Garment]) -> list[Look]:
    main = q.main

    def choices(category: str) -> list[Garment]:
        if main and main.category == category:
            return [main]
        return [x for x in stock if x.category == category]

    tops, bottoms = choices("top"), choices("bottom")
    outerwear, shoes = choices("outerwear"), choices("footwear")
    if not bottoms or not (tops or outerwear):
        return []

    # A bounded beam avoids the full wardrobe cross product. Score every item in
    # each category before truncation, so a late addition can still win.
    layers: list[Garment | None] = [None]
    limits = category_limits(q)
    if (
        not tops
        or (main and main.category == "outerwear")
        or (limits.exact and "outerwear" in limits.allowed)
    ):
        layers = list(outerwear)
    elif not main or main.category in ("bottom", "footwear"):
        layers = [*outerwear, None] if "看展" in q.text else [None, *outerwear]
    groups = [layers, tops or [None], bottoms, shoes]
    scene = requested_scene(q.text)
    main_id = main.id if main else None
    partial: list[list[Garment]] = [[main]] if main else [[]]
    for group in groups:
        if not group or (main and group == [main]):
            continue
        if group is shoes and vary_clothes(q.text):
            # Give each outfit a first shoe before the beam fills with tied shoe variants.
            candidates = [row + [shoe] for shoe in shoes for row in partial]
        else:
            candidates = [row + [item] if item else row for row in partial for item in group]
        if len(candidates) > 48:
            partial = nlargest(
                48,
                candidates,
                key=lambda row: (
                    scene_priority(row, scene, main_id),
                    assess(row, q.text, main_id=main_id, details=q.mainDetails).score,
                ),
            )
        else:
            partial = candidates
    looks = []
    for row in partial:
        by_category = {x.category: x for x in row}
        bottom = by_category["bottom"]
        parts = [
            as_item(by_category[k])
            for k in ("outerwear", "top", "bottom", "footwear")
            if k in by_category
        ]
        title = "周末叠穿" if "outerwear" in by_category else "日常休闲"
        reason = f"用{bottom.name}衔接上下身，先看整体比例。"
        if "迷彩" in bottom.name:
            title = "户外工装"
            reason = "让迷彩裤成为重点，上身尽量少叠加图案。"
        elif bottom.id == "W01":
            reason = "水洗蓝有深浅层次，直筒裤型适合日常出门。"
        looks.append(Look(title=title, reason=reason, items=parts))
    return rank(looks, q)[:6] if len(looks) > 6 else looks


def rules(q: Request, stock: list[Garment]) -> Result:
    return Result(
        provider="rules", looks=closet(q, stock) if q.mode == "closet" else inspiration(q)
    )


def recommend(q: Request, stock: list[Garment], planner: Planner = rules) -> Result:
    """Resolve IDs on the server before planning, then check every returned item."""
    by_id = {x.id: x for x in stock}
    if q.mode == "closet" and q.owned is not None:
        if any(x.id not in by_id for x in q.owned):
            raise StaleInventory
        stock = [by_id[x.id] for x in q.owned]
    elif q.mode == "free":
        stock = []
    main = by_id.get(q.main.id, q.main) if q.main else None
    no_camo = q.noCamo or bool(re.search("不要迷彩|避开迷彩|不穿迷彩", q.text))
    if main and no_camo and "迷彩" in main.name:
        raise ValueError("主单品是迷彩款，请先更换主单品。")
    stock = [x for x in stock if x != main and not (no_camo and "迷彩" in x.name)]
    count = q.count or requested_count(q.text)
    clean = q.model_copy(update={"main": main, "owned": None, "noCamo": no_camo, "count": count})
    limits = category_limits(clean)
    stock = [x for x in stock if x.category in limits.allowed]
    if limits.exact or limits.allowed != ALL:
        available = {x.category for x in stock} if q.mode == "closet" else set(ALL)
        if main:
            available.add(main.category)
        if not limits.feasible(available):
            return Result(provider="rules", looks=[])
    result = planner(clean, stock)
    allowed = {x.id: x for x in stock}
    if main:
        allowed[main.id] = main
    seen = set()
    unique = []
    for look in result.looks:
        ids = frozenset(x.id for x in look.items)
        if len(ids) != len(look.items) or (main and main.id not in ids):
            raise InvalidPlan
        if q.mode == "closet" and not ids.issubset(allowed):
            raise InvalidPlan
        look.items = [as_item(allowed[x.id]) if x.id in allowed else x for x in look.items]
        categories = {x.category for x in look.items}
        if len(categories) != len(look.items):
            raise InvalidPlan
        if no_camo and any("迷彩" in x.name for x in look.items):
            raise InvalidPlan
        if not limits.accepts(categories):
            continue
        if ids not in seen:
            seen.add(ids)
            unique.append(look)
    # Validate all candidates before selecting winners. The bundled knit demo
    # keeps its hand-curated order for side-by-side comparisons with sample photos.
    demo = result.provider == "rules" and (
        (q.mode == "free" and main in (None, KNIT))
        or (main == KNIT and all(item in SAMPLES for item in stock) and not q.text)
    )
    limit = count or (3 if q.mode == "free" else 6)
    result.looks = rank(unique, clean, preserve_order=demo)[:limit]
    return result
