"""Tool execution with every guard outside the model (sections 17, 20, 52, 53):
role allowlist -> input validation -> permissions -> approval gate ->
idempotency -> timeout + retry -> compact result -> trace."""
from __future__ import annotations

import asyncio
import hashlib
import json
from datetime import datetime, timezone
from typing import Any

from pydantic import ValidationError

from ..db.client import DBError, db
from ..memory.working import compact_tool_result
from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..observability.tracing import set_output, span
from . import registry
from .registry import AgentRole, ToolSpec


class ToolDenied(Exception):
    pass


def args_hash(tool_id: str, tenant_id: str | None, args: dict) -> str:
    return hashlib.sha256(json.dumps([tool_id, tenant_id, args], sort_keys=True, default=str).encode()).hexdigest()


async def _approval_state(ctx: RequestContext, spec: ToolSpec, args: dict, approval_id: str | None) -> dict | None:
    """Returns None when execution may proceed; otherwise the approval record to hand back."""
    if not (spec.requires_confirmation or spec.risk_level == "critical"):
        return None
    h = args_hash(spec.tool_id, ctx.tenant_id, args)
    if approval_id:
        row = await db().one("ai_approvals", "*", {"id": f"eq.{approval_id}"})
        if row and row["status"] == "approved" and row["tool_id"] == spec.tool_id and row["arguments"].get("_hash") == h \
                and (row["tenant_id"] or None) == (ctx.tenant_id or None):
            return None
        raise ToolDenied("approval is missing, not approved, or for different arguments")
    row = (await db().insert("ai_approvals", {
        "tenant_id": ctx.tenant_id, "requested_by": ctx.user_id or ctx.auth_kind, "tool_id": spec.tool_id,
        "arguments": {**args, "_hash": h}, "risk_level": spec.risk_level,
        "reason": f"{spec.tool_id} is {spec.risk_level}-risk and needs human approval", "status": "pending", "trace_id": ctx.trace_id,
        "workflow_id": ctx.workflow_id}))[0]
    return {"status": "approval_required", "approval_id": row["id"], "tool": spec.tool_id,
            "message": "A person must approve this action before it runs."}


async def execute(ctx: RequestContext, rec: TraceRecorder | None, tool: str, raw_args: dict, *,
                  role: AgentRole = "assistant", approval_id: str | None = None, idempotency_key: str | None = None) -> dict:
    spec = registry.get(tool) or registry.by_name(tool)
    with span(f"tool {tool}", "tool", input={"args": raw_args, "role": role}) as s:
        if not spec or not spec.enabled:
            raise ToolDenied(f"unknown or disabled tool {tool}")
        if role not in spec.roles:
            raise ToolDenied(f"{role} agents may not use {spec.tool_id}")
        try:
            args = spec.input_model.model_validate(raw_args)
        except ValidationError as e:
            s.set_attribute("error.kind", "invalid_arguments")
            return {"status": "invalid_arguments", "errors": json.loads(e.json(include_url=False))[:5]}
        missing = [p for p in spec.required_permissions if not ctx.can(p)]
        if missing:
            s.set_attribute("error.kind", "permission_denied")
            return {"status": "permission_denied", "missing": missing}
        clean = args.model_dump(mode="json")
        pending = await _approval_state(ctx, spec, clean, approval_id)
        if pending:
            set_output(s, pending)
            return pending

        key = None
        if spec.has_side_effect:
            key = idempotency_key or f"{spec.tool_id}:{args_hash(spec.tool_id, ctx.tenant_id, clean)}"
            prior = await db().one("ai_idempotency", "*", {"key": f"eq.{key}"})
            if prior and prior["status"] == "succeeded":
                s.set_attribute("idempotent_replay", True)
                return {**(prior["response"] or {}), "idempotent_replay": True}
            if prior and prior["status"] == "in_progress":
                return {"status": "in_progress", "message": "The same action is already running."}
            try:
                await db().insert("ai_idempotency", {"key": key, "tenant_id": ctx.tenant_id, "tool_id": spec.tool_id,
                                                     "request_hash": args_hash(spec.tool_id, ctx.tenant_id, clean), "status": "in_progress"}, returning=False)
            except DBError:
                return {"status": "in_progress", "message": "The same action is already running."}

        attempts = spec.retry_policy.get("max_attempts", 1) if spec.read_only else 1
        last: Exception | None = None
        for attempt in range(attempts):
            try:
                result = await asyncio.wait_for(spec.handler(ctx, args), timeout=spec.timeout_ms / 1000)
                break
            except (asyncio.TimeoutError, DBError) as e:
                last = e
                if attempt + 1 < attempts:
                    await asyncio.sleep(spec.retry_policy.get("backoff_ms", 300) / 1000)
        else:
            if key:
                await db().update("ai_idempotency", {"status": "failed", "response": {"error": str(last)}}, {"key": f"eq.{key}"}, returning=False)
            raise last or RuntimeError("tool failed")
        if key:
            await db().update("ai_idempotency", {"status": "succeeded", "response": result}, {"key": f"eq.{key}"}, returning=False)
        if approval_id:
            await db().update("ai_approvals", {"status": "executed", "result": result,
                                               "decided_at": datetime.now(timezone.utc).isoformat()}, {"id": f"eq.{approval_id}"}, returning=False)
        if rec is not None and spec.tool_id not in rec.tools_invoked:
            rec.tools_invoked.append(spec.tool_id)
        set_output(s, result)
        return result


def result_for_model(result: Any) -> str:
    return compact_tool_result(result)
