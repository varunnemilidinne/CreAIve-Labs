"""web.fetch: read one public web page for research, save it as a source
(raw content kept, content hash), and return a compact untrusted excerpt.
Research agents discover pages with the provider's web_search tool and read
them only through this fetcher (SSRF-safe, size-limited, text only)."""
from __future__ import annotations

import httpx
from pydantic import BaseModel, Field

from ...knowledge import sources as source_store
from ...knowledge.trade_profiles import slug
from ...observability.context import RequestContext
from ...security.guardrails import UnsafeURL, check_url, wrap_untrusted
from ..registry import ToolSpec, register

MAX_BYTES = 2_000_000


class WebFetch(BaseModel):
    url: str = Field(max_length=1000)
    source_type: str = Field(pattern="^(OFFICIAL_BUSINESS|GOVERNMENT|REGULATOR|TRADE_ASSOCIATION|COMPETITOR|DIRECTORY|BLOG|OTHER)$")
    trade: str | None = Field(default=None, max_length=60)
    focus: str | None = Field(default=None, max_length=200, description="What you are looking for on this page")
    offset: int = Field(default=0, ge=0, le=400_000, description="Character offset to continue reading a long page")


async def web_fetch(ctx: RequestContext, a: WebFetch) -> dict:
    try:
        check_url(a.url)
    except UnsafeURL as e:
        return {"status": "blocked", "reason": str(e)}
    try:
        url = a.url
        async with httpx.AsyncClient(timeout=20, follow_redirects=False, headers={"User-Agent": "creAIveLabs-research/1.0 (+https://www.creaivelabs.com)"}) as c:
            for _ in range(5):  # follow redirects manually; every hop is checked before it is requested
                r = await c.get(url)
                if r.status_code in (301, 302, 303, 307, 308) and r.headers.get("location"):
                    url = str(r.url.join(r.headers["location"]))
                    check_url(url)
                    continue
                break
    except (httpx.HTTPError, UnsafeURL) as e:
        return {"status": "error", "reason": str(e)[:200]}
    ctype = r.headers.get("content-type", "")
    if r.status_code != 200 or not any(t in ctype for t in ("text/html", "text/plain", "application/xhtml")):
        return {"status": "unreadable", "http_status": r.status_code, "content_type": ctype[:60]}
    raw = r.text[:MAX_BYTES]
    text = source_store.normalize(raw)
    if len(text) < 200:
        return {"status": "unreadable", "reason": "page has almost no text"}
    title = ""
    if "<title" in raw.lower():
        import re
        m = re.search(r"<title[^>]*>(.*?)</title>", raw, re.S | re.I)
        title = source_store.normalize(m.group(1))[:200] if m else ""
    src = await source_store.save_source(source_store.SourceIn(source_type=a.source_type, content=raw, url=str(r.url), title=title,
                                                               trade=slug(a.trade) if a.trade else None, tenant_id=ctx.tenant_id))
    window = text[a.offset:a.offset + 12000] if a.offset else text
    excerpt = window[:6000]
    if a.focus and not a.offset:
        from ...context.compiler import compress
        excerpt = compress(text, a.focus, max_chars=6000)
    wrapped, findings = wrap_untrusted(excerpt[:6000], str(r.url))
    more = a.offset + 6000 < len(text)
    return {"status": "ok", "source_id": src["id"], "url": str(r.url), "title": title, "chars": len(text),
            "next_offset": (a.offset + 6000) if more else None, "injection_findings": findings, "content": wrapped}


register(ToolSpec("web.fetch", "research", "Fetch one public web page, save it as a source, and return its text (untrusted). "
                  "Quote evidence for claims exactly from this text.", WebFetch, web_fetch, ("knowledge.write",),
                  read_only=False, roles=("research", "system"), timeout_ms=30_000, cost_class="web", keywords=("web", "page", "url")))
