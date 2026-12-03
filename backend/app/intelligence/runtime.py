"""The creAIve Intelligence Runtime: the single path from product features to
any LLM provider.

`call_model` is the only place in the platform that invokes a provider. It
enforces budgets, follows the routing plan (primary -> retries -> provider
fallback -> escalation), validates structured output with a bounded repair
loop, and records usage, cost and spans on the trace.
"""
from __future__ import annotations

import asyncio
import json
import time
import uuid
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator, Awaitable, Callable

from opentelemetry import trace as otel

from .budgets import budget
from .models.providers import providers
from .models.registry import registry
from .models.types import ModelRequest, ModelResponse, ProviderError, Usage
from .observability.context import RequestContext, bind, unbind
from .observability.traces import TraceRecorder
from .observability.tracing import set_output, span, tracer
from .router.model_router import RoutePlan, TaskClass, plan as plan_route

Validator = Callable[[ModelResponse], "tuple[bool, str] | Awaitable[tuple[bool, str]]"]


class ValidationFailed(Exception):
    def __init__(self, message: str, response: ModelResponse | None = None):
        super().__init__(message)
        self.response = response


class CircuitBreaker:
    """Opens for a provider after 5 failures within 60s; half-opens after 30s."""
    FAILS, WINDOW, COOL = 5, 60.0, 30.0

    def __init__(self) -> None:
        self.failures: dict[str, list[float]] = {}
        self.open_until: dict[str, float] = {}

    def allow(self, provider: str) -> bool:
        return time.monotonic() >= self.open_until.get(provider, 0)

    def fail(self, provider: str) -> None:
        now = time.monotonic()
        f = [t for t in self.failures.get(provider, []) if now - t < self.WINDOW] + [now]
        self.failures[provider] = f
        if len(f) >= self.FAILS:
            self.open_until[provider] = now + self.COOL
            self.failures[provider] = []

    def ok(self, provider: str) -> None:
        self.failures.pop(provider, None)


breaker = CircuitBreaker()


def estimate_input_tokens(req: ModelRequest) -> int:
    chars = len(json.dumps(req.system or "")) + len(json.dumps(req.tools or []))
    images = 0
    for m in req.messages:
        c = m.get("content")
        if isinstance(c, str):
            chars += len(c)
            continue
        for b in c or []:
            if b.get("type") == "image":
                images += 1
            else:
                chars += len(json.dumps(b))
    return chars // 4 + images * 1600


class IntelligenceRuntime:
    # -- tracing scope -----------------------------------------------------
    @asynccontextmanager
    async def traced(self, ctx: RequestContext, name: str, task_type: str | None = None) -> AsyncIterator[TraceRecorder]:
        """Root span + trace record for one AI request. Finishes the trace even on error."""
        with tracer.start_as_current_span(name, attributes={"creaive.kind": "request", "feature": ctx.feature,
                                                             "tenant_id": ctx.tenant_id or ""}, end_on_exit=False) as root:
            trace_id = format(root.get_span_context().trace_id, "032x")
            ctx.trace_id = trace_id
            token = bind(ctx)
            rec = TraceRecorder(ctx=ctx, trace_id=trace_id, task_type=task_type)
            status, error = "success", None
            try:
                yield rec
            except ValidationFailed as e:
                status, error = "rejected", str(e)
                raise
            except budget.BudgetExceeded as e:
                status, error = "rejected", str(e)
                raise
            except Exception as e:
                status, error = "error", f"{type(e).__name__}: {e}"
                root.set_status(otel.Status(otel.StatusCode.ERROR, error[:300]))
                raise
            finally:
                unbind(token)
                root.end()
                await rec.finish(getattr(rec, "status_override", None) or status,
                                 final_result=getattr(rec, "final_result", None), error=error,
                                 business_outcome=getattr(rec, "business_outcome", None))

    # -- the one provider call path -----------------------------------------
    async def _try_candidates(self, rec: TraceRecorder, candidates: list[str], req: ModelRequest) -> ModelResponse:
        last: Exception | None = None
        for i, model_id in enumerate(candidates):
            spec = registry.get(model_id)
            if not spec:
                last = ProviderError("registry", f"unknown model {model_id}", kind="invalid")
                continue
            provider = providers().get(spec.provider)
            if not provider or not provider.available or not breaker.allow(spec.provider):
                last = ProviderError(spec.provider, "provider unavailable or circuit open", kind="unavailable")
                continue
            if i > 0:
                rec.fallbacks += 1
            for attempt in range(2):
                with span(f"model {model_id}", "model", provider=spec.provider, model=model_id, attempt=attempt,
                          max_tokens=req.max_tokens, input={"messages": len(req.messages), "tools": [t.get("name") for t in req.tools]}) as s:
                    try:
                        resp = await provider.generate(model_id, req)
                    except ProviderError as e:
                        s.set_attribute("error.kind", e.kind)
                        breaker.fail(spec.provider)
                        last = e
                        if e.kind == "invalid":
                            raise  # a bad request fails the same way everywhere
                        if e.retryable and attempt == 0:
                            rec.retries += 1
                            await asyncio.sleep(0.6)
                            continue
                        break  # next candidate (provider fallback)
                    breaker.ok(spec.provider)
                    cost = spec.cost(resp.usage)
                    s.set_attribute("tokens.input", resp.usage.input_tokens)
                    s.set_attribute("tokens.output", resp.usage.output_tokens)
                    s.set_attribute("tokens.cached", resp.usage.cache_read_tokens)
                    s.set_attribute("cost_usd", round(cost, 6))
                    set_output(s, {"stop_reason": resp.stop_reason, "text": resp.text[:1500],
                                   "tool_uses": [t.get("name") for t in resp.tool_uses]})
                    rec.add_usage(spec.provider, model_id, resp.usage.input_tokens, resp.usage.output_tokens,
                                  resp.usage.cache_read_tokens, resp.usage.cache_write_tokens, cost)
                    budget.note_spend(rec.ctx.tenant_id, resp.usage.input_tokens + resp.usage.output_tokens, cost)
                    return resp
        raise last or ProviderError("runtime", "no model available", kind="unavailable")

    async def call_model(self, ctx: RequestContext, rec: TraceRecorder, route: RoutePlan, req: ModelRequest, *,
                         validate: Validator | None = None, max_repairs: int = 1) -> ModelResponse:
        spec = registry.get(route.primary)
        est_in = estimate_input_tokens(req)
        est_cost = spec.cost(Usage(input_tokens=est_in, output_tokens=req.max_tokens)) if spec else 0.0
        await budget.check(ctx.tenant_id, est_in + req.max_tokens, est_cost)
        rec.router_result = {**(rec.router_result or {}), "model_plan": route.as_dict()}
        ladder = [route.primary, *route.escalation_chain]
        last_error = ""
        for level, model_id in enumerate(ladder):
            if level > 0:
                rec.escalations += 1
            candidates = [model_id, *route.fallbacks.get(model_id, [])]
            resp = await self._try_candidates(rec, candidates, req)
            if validate is None:
                return resp
            attempt_req = req
            for repair in range(max_repairs + 1):
                with span("validate output", "validator", model=model_id, repair=repair) as vs:
                    result = validate(resp)
                    ok, err = (await result) if asyncio.iscoroutine(result) else result
                    vs.set_attribute("valid", ok)
                    if not ok:
                        vs.set_attribute("error", err[:500])
                if ok:
                    return resp
                last_error = err
                if repair == max_repairs:
                    break
                rec.retries += 1
                attempt_req = attempt_req.model_copy(update={"messages": [
                    *attempt_req.messages,
                    {"role": "assistant", "content": [b for b in resp.content if b.get("type") in ("text", "tool_use")] or [{"type": "text", "text": "(empty)"}]},
                    *([{"role": "user", "content": [{"type": "tool_result", "tool_use_id": b["id"], "content": "rejected"} for b in resp.tool_uses]
                        + [{"type": "text", "text": f"Your previous output failed validation: {err}\nReturn a corrected result."}]}]
                      if resp.tool_uses else
                      [{"role": "user", "content": f"Your previous output failed validation: {err}\nReturn a corrected result."}]),
                ]})
                resp = await self._try_candidates(rec, [model_id, *route.fallbacks.get(model_id, [])], attempt_req)
        raise ValidationFailed(f"output failed validation after escalation: {last_error}")

    # -- drop-in Messages API for existing call sites --------------------------
    async def messages(self, ctx: RequestContext, body: dict) -> dict:
        task = TaskClass(body.pop("task", "PASSTHROUGH"))
        req = ModelRequest(
            model=body.get("model"), system=body.get("system"), messages=body["messages"],
            max_tokens=int(body.get("max_tokens", 1024)), temperature=body.get("temperature"),
            tools=body.get("tools") or [], tool_choice=body.get("tool_choice"),
            stop_sequences=body.get("stop_sequences"),
            cache_system=len(json.dumps(body.get("system") or "")) > 4000,
            timeout_s=float(body.get("timeout_s", 280)),
        )
        needs_vision = any(isinstance(m.get("content"), list) and any(b.get("type") == "image" for b in m["content"]) for m in req.messages)
        async with self.traced(ctx, f"messages {ctx.feature}", task.value) as rec:
            route = await plan_route(task, ctx, hint_model=req.model, needs_vision=needs_vision,
                                     needs_tools=bool(req.tools), allow_escalation=False)
            rec.router_result = {"route": "passthrough", "task": task.value}
            resp = await self.call_model(ctx, rec, route, req)
            rec.final_result = {"stop_reason": resp.stop_reason, "chars": len(resp.text)}
            out = resp.anthropic_shape()
            out["_intelligence"] = {"trace_id": rec.trace_id, "model": resp.model, "cost_usd": round(rec.cost_usd, 6),
                                    "fallbacks": rec.fallbacks, "retries": rec.retries}
            return out


runtime = IntelligenceRuntime()


def new_id() -> str:
    return uuid.uuid4().hex
