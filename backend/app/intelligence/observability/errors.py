"""Sentry error monitoring (active when SENTRY_DSN is set)."""
from __future__ import annotations

from ..config import settings


def init_sentry() -> bool:
    if not settings().sentry_dsn:
        return False
    import sentry_sdk
    sentry_sdk.init(dsn=settings().sentry_dsn, environment=settings().environment, release=settings().git_sha,
                    traces_sample_rate=0.0, send_default_pii=False)
    return True
