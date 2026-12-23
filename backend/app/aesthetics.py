"""Soft menswear preferences. Never create garments or rewrite inventory here."""

import re
from collections.abc import Sequence
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from pydantic import BaseModel, Field, TypeAdapter

from .models import Garment, Look, Request, StylingAdvice


class Rule(BaseModel):
    id: str
    label: str
    sources: list[int]
    weight: int = Field(ge=0)
    guide: str


_RULES = TypeAdapter(list[Rule]).validate_json(
    Path(__file__).with_name("style_rules.json").read_bytes()
)
RULES = {r.id: r for r in _RULES}


def planner_guide() -> str:
    return "下列为软偏好，不能覆盖用户要求、主单品和库存约束。" + "".join(
        rule.guide for rule in RULES.values()
    )


@dataclass(frozen=True)
class Features:
    colors: frozenset[str]
    shade: str
    bold: bool
    graphic: bool
    texture: str
    style: str


def first_match(text: str, groups: dict[str, str]) -> str:
    return next((key for key, pattern in groups.items() if re.search(pattern, text)), "")


STYLES = {
    "work": "工装|军旅|迷彩|战术|户外|登山|工靴|马丁靴",
    "smart": "通勤|正装|商务|西裤|西装|乐福|德比|牛津|衬衫",
    "sport": "运动|跑步|跑鞋|篮球|棒球|球衣|束脚",
    "casual": "休闲|日系|卫衣|牛仔|帆布|休闲鞋",
}
TEXTURES = {
    "knit": "针织|毛衣|罗纹|羊毛",
    "denim": "牛仔|丹宁",
    "leather": "皮革|皮衣|皮夹克|皮面|麂皮|皮鞋",
    "cotton": "纯棉|重磅棉|全棉|棉质",
    "shell": "尼龙|冲锋衣|防撕裂|涤纶",
    "linen": "亚麻|棉麻",
}
COLOR = re.compile("藏青|卡其|驼色|咖啡色|米白|米色|灰褐|橄榄绿|[黑白灰蓝绿红黄紫粉橙棕褐]")
FAMILY = {
    "藏青": "蓝",
    "卡其": "棕",
    "驼色": "棕",
    "咖啡色": "棕",
    "米白": "白",
    "米色": "米",
    "灰褐": "棕",
    "橄榄绿": "绿",
    "褐": "棕",
}


@lru_cache(maxsize=1024)
def features(text: str) -> Features:
    colors = frozenset(FAMILY.get(c, c) for c in COLOR.findall(text))
    shade = first_match(text, {"dark": "深|炭|藏青|墨绿", "light": "浅|淡|米白|银灰"})
    bold = bool(re.search("荧光|高饱和|亮[蓝绿红黄紫橙粉]|正红|宝蓝|鲜艳|大红", text))
    graphic = bool(
        re.search("迷彩|豹纹|大面积印花|大印花|满印|大图案|大标志|大logo|扎染", text, re.I)
    )
    return Features(
        colors, shade, bold, graphic, first_match(text, TEXTURES), first_match(text, STYLES)
    )


@dataclass(frozen=True)
class Assessment:
    points: dict[str, int]
    highlights: list[str]
    tip: str

    @property
    def score(self) -> int:
        return sum(self.points.values())


def wearing_tip(names: dict[str, str]) -> str:
    """Only mention pieces and construction details present in this version."""
    top, outer, pants = (names.get(key, "") for key in ("top", "outerwear", "bottom"))
    tips = []
    if outer and top and re.search("夹克|外套|西装|开衫|风衣|大衣", outer):
        tips.append("外套敞开穿，露出内搭的纵向线条")
    elif re.search("短款|短版|齐胯|短夹克", outer or top):
        tips.append("让短上装的下摆自然落在腰胯之间")
    elif "长袖衬衫" in top and not outer:
        tips.append("袖口顺着原折线挽一折，领口自然放松")
    elif re.search("衬衫", top) and not outer:
        tips.append("领口松开一颗扣，前摆轻塞进裤腰")
    elif re.search(r"短袖|T\s*恤", top, re.I) and re.search("宽|阔|工装|高腰|迷彩", pants):
        tips.append("把上衣前摆轻塞一点，露出裤腰")
    elif top:
        tips.append("上衣下摆自然放松，避免在腰间堆叠")
    if re.search("束脚|收口|抽绳裤脚|裤脚抽绳", pants):
        tips.append("裤脚在脚踝处自然收拢")
    elif re.search("九分|七分|八分", pants):
        tips.append("保留原裤长，露出脚踝")
    elif "footwear" in names and not re.search("短裤|五分", pants):
        tips.append("裤脚轻搭鞋面，避免堆出多道褶皱")
    elif not tips:
        tips.append("保持腰线清晰，让裤腿顺着原有剪裁垂落")
    return "，".join(tips) + "。"


def assess(
    items: Sequence[Garment],
    intent: str = "",
    title: str = "",
    main_id: str | None = None,
    details: str = "",
) -> Assessment:
    names = {item.category: item.name for item in items}
    if main_id and details:
        for item in items:
            if item.id == main_id:
                names[item.category] += " " + details
    attrs = {k: features(v) for k, v in names.items()}
    points = {}
    highlights = []

    def mark(key: str, direction: int, label: str = ""):
        # A dimension can contribute at most once, regardless of how many cues match.
        points[key] = direction * RULES[key].weight
        if direction > 0:
            highlights.append(label)

    top = names.get("outerwear") or names.get("top", "")
    pants = names.get("bottom", "")
    shoes = names.get("footwear", "")
    palette = [a.colors for a in attrs.values() if a.colors]
    colors = set().union(*palette)
    echo = any(a & b for i, a in enumerate(palette) for b in palette[i + 1 :])
    tonal = any(
        a.colors & b.colors and {a.shade, b.shade} == {"dark", "light"}
        for a in attrs.values()
        for b in attrs.values()
    )
    expressive = bool(re.search("撞色|多彩|高饱和|大胆配色|多色", intent))
    if len(colors) > 3 and not expressive:
        mark("palette", -1)
    elif tonal or echo:
        mark("palette", 1, "同色深浅" if tonal else "色彩呼应")

    graphics = sum(a.graphic for a in attrs.values())
    statements = sum(a.bold or a.graphic for a in attrs.values())
    if statements > 1 and not (expressive or re.search("图案混搭|混搭印花", intent)):
        mark("focus", -1)
    elif (
        graphics == 1
        and statements == 1
        and any(
            not a.graphic and a.colors and a.colors <= {"白", "灰", "黑", "米"}
            for a in attrs.values()
        )
    ):
        mark("focus", 1, "突出主图案")

    wide = bool(re.search("阔腿|宽松|宽腿|宽版|肥腿", pants))
    cropped = bool(re.search("短款|短版|齐胯|短夹克|短宽", top))
    if cropped and re.search("高腰|宽松|阔腿|直筒|长裤|宽腿", pants):
        mark("proportion", 1, "上短下长")
    elif wide and re.search("合身|修身|利落", top):
        mark("proportion", 1, "上收下宽")
    elif (
        wide
        and re.search("过臀|加长|长款", top)
        and not re.search("宽松叠穿|宽松廓形|长款", intent)
    ):
        mark("proportion", -1)

    if shoes:
        light = re.search("薄底|德训|低帮|乐福|窄版", shoes)
        heavy = re.search("厚底|靴|老爹|户外|登山|复古跑鞋", shoes)
        minimal = bool(re.search("极简|轻盈|薄底", intent)) or (
            "极简" in title and not re.search("工装|厚底|户外", intent)
        )
        if re.search("九分", pants) and light:
            mark("footwear", 1, "低帮露踝")
        elif re.search("束脚|运动裤", pants) and re.search("跑鞋|运动鞋|球鞋", shoes):
            mark("footwear", 1, "运动裤鞋衔接")
        elif wide or re.search("工装|迷彩", pants):
            if minimal and light:
                mark("footwear", 1, "轻重反差")
            elif not minimal and heavy:
                mark("footwear", 1, "鞋裤量感平衡")
            elif light and not minimal and re.search("工装|户外", intent):
                mark("footwear", -1)
        elif ("西裤" in pants and re.search("乐福|德比|皮鞋", shoes)) or (
            "牛仔" in pants and re.search("帆布|德训|跑鞋|靴", shoes)
        ):
            mark("footwear", 1, "裤鞋协调")

    if len({a.texture for k, a in attrs.items() if k != "footwear" and a.texture}) >= 2:
        mark("texture", 1, "材质对比")

    styles = [a.style for a in attrs.values() if a.style]
    if len(set(styles)) > 2 and "混搭" not in intent:
        mark("style", -1)
    elif len(styles) >= 2 and len(set(styles)) == 1 and "footwear" not in points:
        mark("style", 1, "风格统一")
    elif len(set(styles)) == 2 and "混搭" in intent:
        mark("style", 1, "风格混搭")

    return Assessment(points, highlights, wearing_tip(names))


def evaluate(look: Look, query: Request) -> Assessment:
    return assess(
        look.items, query.text, look.title, query.main.id if query.main else None, query.mainDetails
    )


SCENES = {
    "smart": "通勤|商务|上班|面试",
    "work": "工装风|户外|登山",
    "sport": "运动|跑步|健身",
    "casual": "日系|休闲",
}


NEGATED_SCENE = re.compile(
    r"(?:不要|不想|不穿|不走|不用|避开|排除|禁止|别)(?:再|太|偏|穿|走|去|要|推荐|搭配)*"
    r"(?:" + "|".join(SCENES.values()) + r"|看展|约会)"
)


def requested_scene(text: str) -> str:
    # The rules client can include a previous request before the latest instruction.
    for turn in reversed(text.split("本轮优先：")):
        positive = NEGATED_SCENE.sub("", turn)
        style = first_match(positive, SCENES)
        if style:
            return style
        if re.search("看展|约会", positive):
            return "outing"
        if positive != turn:
            break  # Do not reintroduce a style just rejected in the latest turn.
    return ""


def scene_priority(
    items: Sequence[Garment], scene: str, main_id: str | None, title: str = ""
) -> int:
    if not scene:
        return 0
    if scene == "outing":
        return int(any(word in title for word in ("日系", "看展", "约会")))
    # An anchor appears in every option. Only the pieces we can change distinguish them.
    styles = {features(item.name).style for item in items if item.id != main_id}
    if scene in styles:
        return 2
    if not any(styles) and first_match(title, STYLES) == scene:
        return 1
    return 0


def vary_clothes(text: str) -> bool:
    return not re.search(
        r"只(?:换|改|替换)(?:一?双)?鞋|不同的?鞋|换双鞋", text.split("本轮优先：")[-1]
    )


def rank(looks: Sequence[Look], query: Request, *, preserve_order: bool = False) -> list[Look]:
    evaluated = [(look, evaluate(look, query)) for look in looks]
    if not preserve_order:
        scene = requested_scene(query.text)
        main_id = query.main.id if query.main else None
        diversify = vary_clothes(query.text)
        repeats: dict[tuple[int, int, frozenset[str]], int] = {}
        ranked = []
        for look, result in evaluated:
            priority = scene_priority(look.items, scene, main_id, look.title)
            # Interleave shoe variants only inside a tie. Never trade away a better outfit.
            clothes = frozenset(x.id for x in look.items if x.category != "footwear")
            group = (priority, result.score, clothes)
            repeat = repeats.get(group, 0) if diversify else 0
            repeats[group] = repeat + 1
            ranked.append(((priority, result.score, -repeat), look, result))
        ranked.sort(key=lambda row: row[0], reverse=True)
        evaluated = [(look, result) for _, look, result in ranked]
    for look, result in evaluated:
        look.advice = StylingAdvice(highlights=result.highlights[:3], tip=result.tip)
    return [look for look, _ in evaluated]
