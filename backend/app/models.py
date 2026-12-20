from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

Category = Literal["top", "outerwear", "bottom", "footwear"]
Identifier = Annotated[str, Field(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
Name = Annotated[str, Field(min_length=1, max_length=80)]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Guest(Model):
    includeSamples: bool = False


class Session(Model):
    token: str


class GarmentFields(Model):
    name: Name
    category: Category


class Garment(GarmentFields):
    id: Identifier


class Item(Garment):
    keyword: str | None = Field(default=None, max_length=120)


class Reference(Model):
    id: Identifier
    # Names from older clients are accepted but never used for inventory matching.
    name: Name | None = None
    category: Category | None = None


class Turn(Model):
    user: str = Field(min_length=1, max_length=160)
    assistant: str = Field(min_length=1, max_length=600)


class Request(Model):
    mode: Literal["closet", "free"]
    webSearch: bool = Field(default=False, strict=True)
    text: str = Field(default="", max_length=300)
    main: Garment | None = None
    owned: list[Reference] | None = Field(default=None, max_length=500)
    noCamo: bool = False
    mainDetails: str = Field(default="", max_length=240)
    count: int | None = Field(default=None, ge=1, le=6, strict=True)
    intent: Literal["plan", "ask", "auto"] = "plan"
    history: list[Turn] = Field(default_factory=list, max_length=6)
    current: str = Field(default="", max_length=2400)

    @model_validator(mode="after")
    def unique_references(self):
        if self.owned is not None and len({v.id for v in self.owned}) != len(self.owned):
            raise ValueError("重复的衣物编号")
        return self


class StylingAdvice(Model):
    highlights: list[str] = Field(max_length=3)
    tip: str = Field(max_length=140)


class Look(Model):
    title: str = Field(min_length=1, max_length=40)
    reason: str = Field(min_length=1, max_length=300)
    items: list[Item] = Field(min_length=2, max_length=4)
    advice: StylingAdvice | None = None


class WebSource(Model):
    url: str
    title: str


class WebEvidence(Model):
    checkedAt: str
    sources: list[WebSource] = Field(min_length=1, max_length=3)


class Result(Model):
    web: WebEvidence | None = None
    provider: Literal["rules", "deepseek"]
    looks: list[Look] = Field(max_length=6)
    reply: str | None = Field(default=None, max_length=600)
