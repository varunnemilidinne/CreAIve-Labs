"""Tool gateway: the only way the model (or an MCP client) can act. The LLM decides WHAT; this
deterministic code decides HOW: allow-list per intent, permissions, argument validation, visitor
confirmation, idempotency, timeouts, tracing, and a durable record of every outcome."""
from __future__ import annotations

import asyncio
import hashlib
import json
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable

from pydantic import BaseModel, ValidationError

from .. import state, store, telemetry
from ..state import Session


@dataclass
class VisitContext:
    session: Session
    allowed: tuple[str, ...]                     # tools this turn's intent may use
    permissions: frozenset[str]                  # what the caller may do at all
    trace_id: str = ""
    caller: str = "chat"                         # chat | mcp
    evidence: list[dict] = field(default_factory=list)   # facts/docs returned by tools (citable sources)
    calls: list[dict] = field(default_factory=list)
    current: str = ""                            # this turn's visitor message (not yet in history)

    def visitor_text(self) -> str:
        return (self.session.visitor_text() + " " + self.current).strip()


Handler = Callable[[VisitContext, Any], Awaitable[dict]]


@dataclass(frozen=True)
class ToolDef:
    name: str
    description: str
    args: type[BaseModel]
    handler: Handler
    permission: str
    side_effect: bool = False
    needs_confirmation: bool = False
    timeout_s: float = 8.0


REGISTRY: dict[str, ToolDef] = {}

CHAT_PERMISSIONS = frozenset({"chat.read", "chat.lead", "chat.demo", "chat.support"})
MCP_READ_PERMISSIONS = frozenset({"chat.read"})


def register(t: ToolDef) -> ToolDef:
    REGISTRY[t.name] = t
    return t


def _hash(obj: Any) -> str:
    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=str).encode()).hexdigest()[:24]


async def call(name: str, raw_args: dict, vc: VisitContext) -> dict:
    started = time.perf_counter()
    t = REGISTRY.get(name)
    status, result, args_out = "error", {}, raw_args
    with telemetry.stage("tool", None, tool=name, session_id=vc.session.session_id) as sp:
        try:
            if t is None:
                status, result = "denied", {"error": f"unknown tool {name}"}
            elif name not in vc.allowed:
                status, result = "denied", {"error": f"{name} is not available for this question"}
            elif t.permission not in vc.permissions:
                status, result = "denied", {"error": "permission denied"}
            else:
                try:
                    parsed = t.args.model_validate(raw_args or {})
                except ValidationError as e:
                    status, result = "invalid", {"error": "invalid arguments", "details": e.errors(include_url=False)[:3]}
                else:
                    args_out = parsed.model_dump()
                    if t.needs_confirmation and not args_out.get("confirmed"):
                        status, result = "needs_confirmation", {"message": "Ask the visitor to confirm before doing this."}
                    else:
                        key = f"{name}:{vc.session.session_id}:{_hash(args_out)}"
                        prior = await state.cache_get("toolres", key) if t.side_effect else None
                        if prior is not None:   # idempotency: a completed side effect is never repeated
                            status, result = "duplicate", prior
                        else:
                            result = await asyncio.wait_for(t.handler(vc, parsed), timeout=t.timeout_s)
                            status = str(result.pop("_status", "ok"))
                            if t.side_effect and status == "ok":
                                await state.cache_set("toolres", result, key, ttl_s=86400)
        except asyncio.TimeoutError:
            status, result = "error", {"error": "timeout"}
        except Exception as e:   # a tool failure never crashes the turn; the model sees the error
            status, result = "error", {"error": type(e).__name__}
        sp.set_attribute("status", status)
    ms = int((time.perf_counter() - started) * 1000)
    telemetry.tool_calls.add(1, {"tool": name, "status": status})
    rec = {"tool": name, "args": args_out, "status": status, "latency_ms": ms}
    vc.calls.append(rec)
    try:
        await store.add_tool_call({"session_id": vc.session.session_id, "tool": name, "args": args_out, "status": status,
                                   "result": result, "latency_ms": ms, "trace_id": vc.trace_id})
    except Exception:
        pass   # the durable log must not block the visitor
    return {"status": status, **result}
