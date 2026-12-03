"""Core routes: health and the drop-in Messages API."""
from __future__ import annotations

from fastapi import APIRouter, Request

from ..config import settings
from ..gateway import rate_limit
from ..gateway.auth import authenticate
from ..models import providers as prov
from ..runtime import runtime

router = APIRouter()


@router.get("/health")
async def health():
    s = settings()
    return {
        "ok": True, "service": "creaive-intelligence", "version": s.git_sha, "environment": s.environment,
        "providers": {n: prov.available(n) for n in ("anthropic", "openai", "gemini")},
        "backends": {"redis": bool(s.redis_url), "clickhouse": bool(s.clickhouse_url), "temporal": bool(s.temporal_address),
                     "sentry": bool(s.sentry_dsn), "otlp": bool(s.otlp_endpoint), "asyncpg": bool(s.database_url)},
    }


@router.post("/v1/messages")
async def messages(request: Request):
    """Anthropic-compatible Messages API. Body = Anthropic params plus
    `feature` (required) and optional `task` (TaskClass)."""
    body = await request.json()
    feature = str(body.pop("feature", "") or "unlabeled")[:80]
    ctx = await authenticate(request, feature)
    await rate_limit.check("messages", f"{ctx.tenant_id or 'platform'}:{feature}")
    return await runtime.messages(ctx, body)
