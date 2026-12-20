"""Read only completed search metadata from DeepSeek's Chat Completions extension."""

from dataclasses import dataclass
from datetime import UTC, datetime
from urllib.parse import urlsplit

from .models import WebEvidence, WebSource


@dataclass(frozen=True)
class WebCompletion:
    content: str
    evidence: WebEvidence


def objects(value):
    if isinstance(value, list):
        yield from (item for item in value if isinstance(item, dict))


def search_evidence(message: dict) -> WebEvidence | None:
    # Model-authored links and text alone are never evidence of a search.
    completed = [
        call
        for step in objects(message.get("server_tool_calls"))
        for call in objects(step.get("calls"))
        if call.get("type") == "deepseek_web_search" and call.get("status") == "completed"
    ]
    if not completed:
        return None
    citations = [
        a["url_citation"]
        for a in objects(message.get("annotations"))
        if a.get("type") == "url_citation" and isinstance(a.get("url_citation"), dict)
    ]
    sources = []
    seen = set()
    results = [row for call in completed for row in objects(call.get("sources"))]
    for row in citations + results:
        url = row.get("url")
        if (
            not isinstance(url, str)
            or len(url) > 2048
            or any(c.isspace() or not c.isprintable() or c == "\\" for c in url)
        ):
            continue
        try:
            parsed = urlsplit(url)
            host = parsed.hostname
            if (
                parsed.scheme != "https"
                or not host
                or parsed.username is not None
                or parsed.port not in (443, None)
            ):
                continue
        except ValueError:
            continue
        if host in seen:
            continue
        seen.add(host)
        title = row.get("title")
        sources.append(
            WebSource(url=url, title=(title.strip()[:90] if isinstance(title, str) else "") or host)
        )
        if len(sources) == 3:
            break
    if not sources:
        return None
    return WebEvidence(checkedAt=datetime.now(UTC).isoformat(timespec="seconds"), sources=sources)
