"""Source store: provenance for every claim. Raw content is kept in Supabase
Storage (private bucket `kb-sources`) and never discarded; the table keeps
metadata, a content hash and a normalized excerpt."""
from __future__ import annotations

import hashlib
import logging
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel, Field

from ..config import settings
from ..db.client import db

log = logging.getLogger("creaive.sources")
BUCKET = "kb-sources"
SOURCE_TYPES = ("OWNER", "OFFICIAL_BUSINESS", "GOVERNMENT", "REGULATOR", "TRADE_ASSOCIATION", "COMPETITOR",
                "DIRECTORY", "DOCUMENT", "BLOG", "INTERNAL", "OTHER")


class SourceIn(BaseModel):
    source_type: str
    content: str
    url: str | None = None
    title: str | None = None
    publisher: str | None = None
    published_at: datetime | None = None
    tenant_id: str | None = None
    trade: str | None = None
    metadata: dict = Field(default_factory=dict)


def normalize(text: str) -> str:
    text = re.sub(r"<script.*?</script>|<style.*?</style>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def independent_key(url: str | None, source_type: str) -> str:
    """Sources from the same registrable domain are not independent."""
    if not url:
        return f"{source_type}:no-url"
    host = (urlparse(url).hostname or "").lower().removeprefix("www.")
    parts = host.split(".")
    return ".".join(parts[-2:]) if len(parts) >= 2 else host


_bucket_ready = False
_texts: dict[str, str] = {}   # source_id -> full normalized text (recent fetches)


async def source_text(source_id: str) -> str | None:
    """Full normalized text of a source, for evidence verification."""
    if source_id in _texts:
        return _texts[source_id]
    row = await db().one("kb_sources", "raw_content_location,normalized_excerpt", {"id": f"eq.{source_id}"})
    if not row:
        return None
    loc = row.get("raw_content_location")
    if loc:
        s = settings()
        try:
            async with httpx.AsyncClient(timeout=20) as c:
                r = await c.get(f"{s.supabase_url}/storage/v1/object/{loc}",
                                headers={"apikey": s.supabase_service_key, "Authorization": f"Bearer {s.supabase_service_key}"})
            if r.status_code == 200:
                _texts[source_id] = normalize(r.text)
                return _texts[source_id]
        except Exception:
            pass
    return row.get("normalized_excerpt")


def evidence_in_source(evidence: str, text: str) -> bool:
    """The quoted evidence must appear in the source (whitespace/case-insensitive)."""
    norm = lambda t: re.sub(r"[^a-z0-9]+", " ", t.lower()).strip()
    return bool(evidence.strip()) and norm(evidence) in norm(text)


async def _store_raw(content_hash: str, raw: str) -> str | None:
    global _bucket_ready
    s = settings()
    headers = {"apikey": s.supabase_service_key, "Authorization": f"Bearer {s.supabase_service_key}"}
    try:
        async with httpx.AsyncClient(timeout=20) as c:
            if not _bucket_ready:
                await c.post(f"{s.supabase_url}/storage/v1/bucket", json={"id": BUCKET, "name": BUCKET, "public": False}, headers=headers)
                _bucket_ready = True
            path = f"{content_hash[:2]}/{content_hash}.txt"
            r = await c.post(f"{s.supabase_url}/storage/v1/object/{BUCKET}/{path}", content=raw.encode(),
                             headers={**headers, "Content-Type": "text/plain; charset=utf-8", "x-upsert": "true"})
            return f"{BUCKET}/{path}" if r.status_code in (200, 201) else None
    except Exception as e:
        log.warning("raw source upload failed: %s", e)
        return None


async def save_source(src: SourceIn) -> dict:
    if src.source_type not in SOURCE_TYPES:
        raise ValueError(f"unknown source_type {src.source_type}")
    normalized = normalize(src.content)
    content_hash = hashlib.sha256(normalized.encode()).hexdigest()
    existing = await db().one("kb_sources", "*", {"content_hash": f"eq.{content_hash}",
                                                  **({"url": f"eq.{src.url}"} if src.url else {"url": "is.null"})})
    if existing:
        _texts[existing["id"]] = normalized
        return existing
    location = await _store_raw(content_hash, src.content)
    row = {
        "source_type": src.source_type, "url": src.url, "title": (src.title or "")[:500] or None,
        "publisher": src.publisher, "published_at": src.published_at.isoformat() if src.published_at else None,
        "retrieved_at": datetime.now(timezone.utc).isoformat(), "content_hash": content_hash,
        "raw_content_location": location, "normalized_excerpt": normalized[:4000], "freshness_score": 1.0,
        "tenant_id": src.tenant_id, "trade": src.trade, "metadata": {**src.metadata, "length": len(normalized)},
    }
    saved = (await db().insert("kb_sources", row))[0]
    _texts[saved["id"]] = normalized
    if len(_texts) > 500:
        _texts.pop(next(iter(_texts)))
    return saved
