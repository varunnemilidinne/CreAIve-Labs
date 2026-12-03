"""Map runtime exceptions to HTTP responses with stable error codes."""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from ..budgets.budget import BudgetExceeded
from ..db.client import DBError
from ..gateway.rate_limit import RateLimited
from ..models.types import ProviderError
from ..runtime import ValidationFailed


def install(app: FastAPI) -> None:
    @app.exception_handler(BudgetExceeded)
    async def _budget(_: Request, e: BudgetExceeded):
        return JSONResponse({"error": str(e), "code": "budget_exceeded", "scope": e.scope}, status_code=429)

    @app.exception_handler(RateLimited)
    async def _rate(_: Request, e: RateLimited):
        return JSONResponse({"error": str(e), "code": "rate_limited"}, status_code=429, headers={"Retry-After": str(e.retry_after)})

    @app.exception_handler(ProviderError)
    async def _provider(_: Request, e: ProviderError):
        status = 400 if e.kind == "invalid" else 503
        return JSONResponse({"error": str(e), "code": f"provider_{e.kind}", "provider": e.provider}, status_code=status)

    @app.exception_handler(ValidationFailed)
    async def _validation(_: Request, e: ValidationFailed):
        return JSONResponse({"error": str(e), "code": "validation_failed"}, status_code=422)

    @app.exception_handler(DBError)
    async def _db(_: Request, e: DBError):
        if e.missing_table:
            return JSONResponse({"error": "Runtime tables are not migrated yet", "code": "setup_required"}, status_code=503)
        return JSONResponse({"error": "Database error", "code": "db_error"}, status_code=502)
