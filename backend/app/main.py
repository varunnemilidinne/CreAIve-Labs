"""FastAPI application for the creAIve Intelligence Runtime."""
from __future__ import annotations

import logging
from urllib.parse import parse_qs, urlencode

from fastapi import FastAPI

from .intelligence.api import admin, core, errors, product
from .intelligence.observability.errors import init_sentry

logging.basicConfig(level=logging.INFO)
PREFIX = "/api/intelligence"


class PathRestore:
    """Vercel rewrites /api/intelligence/<path> to this one function and
    passes the path as `__path`; restore it so FastAPI routes normally."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            qs = parse_qs(scope.get("query_string", b"").decode(), keep_blank_values=True)
            if "__path" in qs:
                sub = qs.pop("__path")[0].strip("/")
                scope = {**scope, "path": f"{PREFIX}/{sub}" if sub else PREFIX, "raw_path": None,
                         "query_string": urlencode(qs, doseq=True).encode()}
        await self.app(scope, receive, send)


def create_app() -> FastAPI:
    init_sentry()
    app = FastAPI(title="creAIve Intelligence Runtime", version="1.0", docs_url=f"{PREFIX}/docs",
                  openapi_url=f"{PREFIX}/openapi.json", redoc_url=None)
    errors.install(app)
    app.include_router(core.router, prefix=PREFIX)
    app.include_router(product.router, prefix=PREFIX)
    app.include_router(admin.router, prefix=PREFIX)
    return app


fastapi_app = create_app()
app = PathRestore(fastapi_app)
