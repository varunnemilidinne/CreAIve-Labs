"""Command-line entry to the runtime, for jobs that outlive a serverless
function (GitHub Actions builds, workers). Same code path as the HTTP API:
routing, budgets, retries, fallbacks and traces.

  echo '{"model": "...", "max_tokens": 100, "messages": [...]}' | \
    python -m backend.app.intelligence.cli messages --feature build-business [--tenant <uuid>]
"""
from __future__ import annotations

import argparse
import asyncio
import json
import sys

from .observability.context import RequestContext
from .runtime import runtime


async def _messages(feature: str, tenant: str | None, body: dict) -> dict:
    body.setdefault("timeout_s", 1500)
    ctx = RequestContext(auth_kind="internal", feature=feature, tenant_id=tenant, permissions=frozenset({"*"}))
    return await runtime.messages(ctx, body)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("command", choices=["messages"])
    ap.add_argument("--feature", required=True)
    ap.add_argument("--tenant", default=None)
    a = ap.parse_args()
    body = json.load(sys.stdin)
    try:
        out = asyncio.run(_messages(a.feature, a.tenant, body))
    except Exception as e:  # report as JSON so the caller can surface it
        json.dump({"error": f"{type(e).__name__}: {e}"}, sys.stdout)
        sys.exit(1)
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
