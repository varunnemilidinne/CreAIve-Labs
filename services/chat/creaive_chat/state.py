"""Redis: active session state and short-term memory, rate limits, retrieval and response caches,
distributed locks, streaming state. Postgres (store.py) stays the durable record."""
from __future__ import annotations

import hashlib
import json
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import asdict, dataclass, field
from typing import Any, AsyncIterator

import redis.asyncio as aioredis

from .policy import HISTORY_TURNS, MAX_IP_PER_DAY, MAX_IP_PER_HOUR, MAX_SESSION_TURNS
from .settings import settings

SESSION_TTL_S = 24 * 3600
CACHE_TTL_S = 3600
_client: aioredis.Redis | None = None


def redis() -> aioredis.Redis:
    global _client
    if _client is None:
        _client = aioredis.from_url(settings().redis_url, decode_responses=True, socket_timeout=2, socket_connect_timeout=2)
    return _client


def use_client(client: aioredis.Redis) -> None:   # tests inject fakeredis
    global _client
    _client = client


@dataclass
class Session:
    session_id: str
    history: list[dict] = field(default_factory=list)     # last HISTORY_TURNS visitor/assistant turns
    summary: str = ""                                      # compact state of older turns
    intents: list[str] = field(default_factory=list)
    last_intent: str | None = None
    recent_intents: list[str] = field(default_factory=list)   # last 3 turns, oldest first
    trade: str | None = None
    lead_id: str | None = None
    demo_requested: bool = False
    turns: int = 0
    page: str | None = None

    def visitor_text(self) -> str:
        return " ".join(m["content"] for m in self.history if m["role"] == "user")


async def load_session(session_id: str) -> Session:
    raw = await redis().get(f"session:{session_id}")
    if not raw:
        return Session(session_id=session_id)
    data = json.loads(raw)
    return Session(**{k: v for k, v in data.items() if k in Session.__dataclass_fields__})


async def save_session(s: Session) -> None:
    older = s.history[:-HISTORY_TURNS]
    if older:   # compact what falls out of the window into the summary (visitor facts only, no model call)
        said = "; ".join(m["content"][:120] for m in older if m["role"] == "user")
        s.summary = (s.summary + " | " + said).strip(" |")[-1200:]
        s.history = s.history[-HISTORY_TURNS:]
    await redis().set(f"session:{s.session_id}", json.dumps(asdict(s)), ex=SESSION_TTL_S)


@asynccontextmanager
async def session_lock(session_id: str, ttl_s: int = 60) -> AsyncIterator[bool]:
    """One turn per session at a time (a double-click or two tabs cannot interleave)."""
    token, key = uuid.uuid4().hex, f"lock:session:{session_id}"
    got = bool(await redis().set(key, token, nx=True, ex=ttl_s))
    try:
        yield got
    finally:
        if got and await redis().get(key) == token:
            await redis().delete(key)


async def hit(key: str, limit: int, window_s: int) -> bool:
    """Fixed-window counter; True when the limit is exceeded."""
    k = f"rl:{key}:{int(time.time() // window_s)}"
    n = await redis().incr(k)
    if n == 1:
        await redis().expire(k, window_s + 5)
    return n > limit


async def rate_limited(session: Session, ip_hash: str | None) -> str | None:
    if session.turns >= MAX_SESSION_TURNS:
        return "session"
    if ip_hash and await hit(f"ip:h:{ip_hash}", MAX_IP_PER_HOUR, 3600):
        return "ip_hour"
    if ip_hash and await hit(f"ip:d:{ip_hash}", MAX_IP_PER_DAY, 86400):
        return "ip_day"
    return None


async def add_spend(usd: float) -> float:
    k = f"spend:{time.strftime('%Y-%m-%d', time.gmtime())}"
    total = await redis().incrbyfloat(k, usd)
    await redis().expire(k, 2 * 86400)
    return float(total)


async def spent_today() -> float:
    return float(await redis().get(f"spend:{time.strftime('%Y-%m-%d', time.gmtime())}") or 0)


def _key(kind: str, *parts: str) -> str:
    return f"cache:{kind}:" + hashlib.sha256("\x1f".join(parts).encode()).hexdigest()[:40]


async def cache_get(kind: str, *parts: str) -> Any | None:
    raw = await redis().get(_key(kind, *parts))
    return json.loads(raw) if raw else None


async def cache_set(kind: str, value: Any, *parts: str, ttl_s: int = CACHE_TTL_S) -> None:
    await redis().set(_key(kind, *parts), json.dumps(value), ex=ttl_s)


async def stream_state(turn_id: str, status: str) -> None:
    await redis().set(f"stream:{turn_id}", status, ex=600)


async def idempotent(key: str, ttl_s: int = 86400) -> bool:
    """True the first time a side-effect key is seen (tool gateway idempotency)."""
    return bool(await redis().set(f"idem:{key}", "1", nx=True, ex=ttl_s))
