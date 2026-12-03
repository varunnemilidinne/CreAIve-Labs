"""Rate limits per tenant + feature. Redis (shared) when configured, else a
per-instance sliding window (same approach as proxy.ts)."""
from __future__ import annotations

import time
from collections import defaultdict, deque

from ..caching.store import redis_client

_windows: dict[str, deque] = defaultdict(deque)

LIMITS = {  # requests per minute
    "default": 60, "messages": 120, "execute": 60, "research": 10, "configure": 5, "admin": 120,
}


class RateLimited(Exception):
    def __init__(self, retry_after: int):
        super().__init__("Too many AI requests. Please wait a moment and try again.")
        self.retry_after = retry_after


async def check(bucket: str, subject: str, limit: int | None = None, window_s: int = 60) -> None:
    lim = limit or LIMITS.get(bucket, LIMITS["default"])
    key = f"rl:{bucket}:{subject}"
    r = redis_client()
    if r is not None:
        n = await r.incr(key)
        if n == 1:
            await r.expire(key, window_s)
        if n > lim:
            raise RateLimited(int(await r.ttl(key)) or window_s)
        return
    now = time.monotonic()
    q = _windows[key]
    while q and now - q[0] > window_s:
        q.popleft()
    if len(q) >= lim:
        raise RateLimited(int(window_s - (now - q[0])) + 1)
    q.append(now)
