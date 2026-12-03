"""The AI trace record (one row in ai_traces per AI request) and its writer.

`TraceRecorder` accumulates everything the build prompt's trace model lists —
router result, prompt version, model, retrieval ids and scores, tools,
tokens, cost, validations, retries, fallbacks, escalations, outcome — and
`finish()` persists it together with its spans and the usage rollup. Writing
never raises: observability must not break the request it observes.
"""
from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Any

from ..config import PLATFORM_TENANT, settings
from ..db.client import db
from .context import RequestContext
from .tracing import take_span_rows

log = logging.getLogger("creaive.trace")


@dataclass
class TraceRecorder:
    ctx: RequestContext
    trace_id: str
    task_type: str | None = None
    started: float = field(default_factory=time.perf_counter)
    router_result: dict | None = None
    prompt_id: str | None = None
    prompt_version: int | None = None
    provider: str | None = None
    model: str | None = None
    retrieval_query: str | None = None
    retrieved_claim_ids: list[str] = field(default_factory=list)
    retrieved_source_ids: list[str] = field(default_factory=list)
    retrieval_scores: list[dict] = field(default_factory=list)
    reranker_scores: list[dict] = field(default_factory=list)
    tools_discovered: list[str] = field(default_factory=list)
    tools_exposed: list[str] = field(default_factory=list)
    tools_invoked: list[str] = field(default_factory=list)
    input_tokens: int = 0
    cached_input_tokens: int = 0
    cache_write_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0
    validation: dict | None = None
    retries: int = 0
    fallbacks: int = 0
    escalations: int = 0
    versions: dict = field(default_factory=dict)
    models_used: list[str] = field(default_factory=list)

    def add_usage(self, provider: str, model: str, input_tokens: int, output_tokens: int,
                  cached: int = 0, cache_write: int = 0, cost: float = 0.0) -> None:
        self.provider, self.model = provider, model
        if model not in self.models_used:
            self.models_used.append(model)
        self.input_tokens += input_tokens
        self.output_tokens += output_tokens
        self.cached_input_tokens += cached
        self.cache_write_tokens += cache_write
        self.cost_usd += cost

    async def finish(self, status: str, final_result: Any = None, error: str | None = None,
                     business_outcome: str | None = None) -> None:
        latency = int((time.perf_counter() - self.started) * 1000)
        row = {
            "trace_id": self.trace_id,
            "tenant_id": self.ctx.tenant_id,
            "user_id": self.ctx.user_id,
            "request_id": self.ctx.request_id,
            "session_id": self.ctx.session_id,
            "workflow_id": self.ctx.workflow_id,
            "agent_run_id": self.ctx.agent_run_id,
            "feature": self.ctx.feature,
            "task_type": self.task_type,
            "router_result": self.router_result,
            "prompt_id": self.prompt_id,
            "prompt_version": self.prompt_version,
            "provider": self.provider,
            "model": self.model,
            "retrieval_query": self.retrieval_query,
            "retrieved_claim_ids": self.retrieved_claim_ids or None,
            "retrieved_source_ids": self.retrieved_source_ids or None,
            "retrieval_scores": self.retrieval_scores or None,
            "reranker_scores": self.reranker_scores or None,
            "tools_discovered": self.tools_discovered or None,
            "tools_exposed": self.tools_exposed or None,
            "tools_invoked": self.tools_invoked or None,
            "input_tokens": self.input_tokens,
            "cached_input_tokens": self.cached_input_tokens,
            "cache_write_tokens": self.cache_write_tokens,
            "output_tokens": self.output_tokens,
            "latency_ms": latency,
            "cost_usd": round(self.cost_usd, 6),
            "validation": self.validation,
            "retries": self.retries,
            "fallbacks": self.fallbacks,
            "escalations": self.escalations,
            "status": status,
            "error": (error or "")[:2000] or None,
            "final_result": final_result,
            "business_outcome": business_outcome,
            "versions": {**self.versions, "runtime": settings().git_sha, "models_used": self.models_used},
        }
        spans = take_span_rows(self.trace_id, self.ctx.tenant_id)
        try:
            await db().upsert("ai_traces", row, on_conflict="trace_id")
            if spans:
                await db().insert("ai_spans", spans, returning=False)
            if self.input_tokens or self.output_tokens:
                await db().rpc("ai_record_usage", {
                    "p_tenant": self.ctx.tenant_id or PLATFORM_TENANT, "p_input": self.input_tokens,
                    "p_cached": self.cached_input_tokens, "p_output": self.output_tokens, "p_cost": round(self.cost_usd, 6)})
        except Exception as e:  # never break the request
            log.warning("trace write failed: %s", e)
        try:
            from .clickhouse import export_trace
            export_trace(row, spans)
        except Exception as e:
            log.warning("clickhouse export failed: %s", e)
