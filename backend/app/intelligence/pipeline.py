"""IntelligenceRuntime.execute: the full request pipeline (sections 2, 57).

auth/tenant (gateway) -> trace -> intent router -> deterministic SQL answer?
-> context (tenant/customer memory) -> hierarchical retrieval (web only when
allowed) -> claims/conflicts -> lazy tools -> model router -> agent/answer ->
structured output -> deterministic validation (citations must exist) ->
execution (guarded tools) -> trace + outcome.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from . import flags
from .agents.loop import run_agent
from .caching import store as cache
from .context.compiler import ContextRequest, compile_context
from .knowledge import claims as claim_store
from .knowledge import versions
from .memory.customer import customer_state
from .memory.tenant import tenant_state
from .models.types import ModelRequest
from .observability.context import RequestContext
from .observability.traces import TraceRecorder
from .prompts import registry as prompts
from .retrieval.embeddings import embed_one
from .retrieval.progressive import RetrievalResult, Sufficiency, retrieve
from .router import deterministic
from .router.intent import TASK_FOR_INTENT, Intent, route
from .router.model_router import TaskClass, plan
from .tools.discovery import discover


class ExecuteRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    session_id: str | None = None
    customer_phone: str | None = Field(default=None, max_length=20)
    allow_web_research: bool = False
    mode: Literal["auto", "answer", "act"] = "auto"


class Answer(BaseModel):
    answer: str
    citations: list[str] = Field(default_factory=list)
    unknowns: list[str] = Field(default_factory=list)


class ExecuteResponse(BaseModel):
    answer: str
    intent: str
    route: dict
    citations: list[dict] = Field(default_factory=list)
    unknowns: list[str] = Field(default_factory=list)
    conflicts: list[dict] = Field(default_factory=list)
    actions: list[dict] = Field(default_factory=list)
    approvals: list[dict] = Field(default_factory=list)
    retrieval: dict | None = None
    workflow_id: str | None = None
    status: Literal["PASS", "FAIL", "UNKNOWN", "REQUIRES_REVIEW"] = "PASS"
    trace_id: str = ""
    cost_usd: float = 0.0
    model: str | None = None


def _check_citations(ids_in_context: set[str]):
    def validate(resp) -> tuple[bool, str]:
        try:
            a = Answer.model_validate(resp.structured or {})
        except Exception as e:
            return False, f"invalid answer structure: {e}"
        unknown_ids = [c for c in a.citations if c not in ids_in_context]
        if unknown_ids:
            return False, f"citations {unknown_ids} are not in the provided material; cite only provided ids"
        if ids_in_context and not a.citations and not a.unknowns:
            return False, "cite the ids you used, or list what is unknown"
        return True, ""
    return validate


async def _answer_from_knowledge(ctx: RequestContext, rec: TraceRecorder, req: ExecuteRequest, intent: Intent,
                                 tstate: dict | None, cstate: dict | None) -> ExecuteResponse:
    from .runtime import runtime
    trade = (tstate or {}).get("trade")
    research_cb = None
    allow_web = intent == Intent.WEB_RESEARCH and req.allow_web_research and await flags.enabled("research.enabled", ctx)
    if allow_web:
        from .agents.research import ResearchRequest, research

        async def research_cb(question: str) -> int:
            res = await research(ctx, rec, ResearchRequest(trade=trade or "small business", questions=[question], workers=[]))
            return len(res.claim_ids)
    retrieval = await retrieve(ctx, rec, req.message, trade=trade, customer_id=req.customer_phone,
                               need=Sufficiency(min_units=1 if intent == Intent.BUSINESS_KNOWLEDGE else 2),
                               allow_web=allow_web, research=research_cb)
    task = TASK_FOR_INTENT[intent]
    bundle = compile_context(ContextRequest(task=task.value, question=req.message, tenant_id=ctx.tenant_id,
                                            permissions=ctx.permissions, tenant_state=tstate, customer_state=cstate,
                                            evidence=retrieval.evidence, conflicts=retrieval.conflicts,
                                            unknowns=retrieval.unknown_predicates + (["no sufficient internal evidence"] if not retrieval.sufficient else []),
                                            role_prompt=(await prompts.get("rag_answer", ctx)).body))
    rec.prompt_id, rec.prompt_version = "rag_answer", (await prompts.get("rag_answer", ctx)).version
    ids = {c["id"] for c in bundle.claims} | {e["id"] for e in bundle.evidence}
    resp = await runtime.call_model(ctx, rec, await plan(task, ctx, signals=("retrieval_conflict",) if retrieval.conflicts else ()),
                                    ModelRequest(system=bundle.system_blocks(), messages=[{"role": "user", "content": bundle.user_content()}],
                                                 max_tokens=700, temperature=0, response_schema=Answer.model_json_schema(),
                                                 response_schema_name="answer"),
                                    validate=_check_citations(ids))
    a = Answer.model_validate(resp.structured)
    cited_claims = await claim_store.with_evidence([c for c in a.citations if c in {x["id"] for x in bundle.claims}])
    status = "PASS" if retrieval.sufficient and not a.unknowns else "UNKNOWN" if not retrieval.sufficient else "REQUIRES_REVIEW" if retrieval.conflicts else "PASS"
    return ExecuteResponse(answer=a.answer, intent=intent.value, route=rec.router_result or {}, unknowns=a.unknowns,
                           citations=cited_claims + [{"id": d["id"], "title": d["title"], "kind": "document"} for d in bundle.evidence if d["id"] in a.citations],
                           conflicts=[{"id": c.id, "statement": c.content} for c in retrieval.conflicts],
                           retrieval={**retrieval.as_dict(), "context": bundle.summary()}, status=status, model=resp.model)


async def _act(ctx: RequestContext, rec: TraceRecorder, req: ExecuteRequest, tstate: dict | None) -> ExecuteResponse:
    tools = discover(ctx, req.message, role="assistant")
    rec.tools_discovered = [t.tool_id for t in tools]
    content = (f"BUSINESS\n{tstate}\n\nREQUEST\n{req.message}" + (f"\n\nCUSTOMER PHONE\n{req.customer_phone}" if req.customer_phone else ""))
    res = await run_agent(ctx, rec, role="assistant", prompt_id="assistant", task=TaskClass.SIMPLE_ACTION, user_content=content,
                          tools=tools, max_steps=6, max_tokens=800)
    status = "REQUIRES_REVIEW" if res.approvals else "PASS" if res.completed else "FAIL"
    return ExecuteResponse(answer=res.text or (res.error or "I could not complete that."), intent=Intent.ACTION.value,
                           route=rec.router_result or {}, actions=res.tool_calls, approvals=res.approvals, status=status)


async def execute(ctx: RequestContext, req: ExecuteRequest) -> ExecuteResponse:
    from .runtime import runtime
    async with runtime.traced(ctx, f"execute {ctx.feature}") as rec:
        decision = await route(ctx, rec, req.message)
        rec.task_type = TASK_FOR_INTENT[decision.intent].value
        intent = Intent.ACTION if req.mode == "act" else decision.intent
        if req.mode == "answer" and intent == Intent.ACTION:
            intent = Intent.BUSINESS_KNOWLEDGE

        # 1. Deterministic first: the database answers counts and lists exactly, with no model.
        if intent in (Intent.DB_QUERY, Intent.BUSINESS_KNOWLEDGE, Intent.ANALYSIS):
            det = await deterministic.answer(ctx, rec, req.message)
            if det:
                rec.router_result = {**(rec.router_result or {}), "resolved_by": "deterministic", "source": det["source"]}
                rec.final_result = {"answer": det["answer"]}
                return ExecuteResponse(answer=det["answer"], intent=intent.value, route=rec.router_result, trace_id=rec.trace_id,
                                       actions=[{"tool": det["source"], "status": "ok"}], cost_usd=round(rec.cost_usd, 6))

        tstate = await tenant_state(ctx.tenant_id)
        cstate = await customer_state(ctx.tenant_id, req.customer_phone)

        if intent == Intent.COMPLEX_PLANNING:
            from .workflows.onboarding import start_reconfigure
            wf = await start_reconfigure(ctx, req.message)
            out = ExecuteResponse(answer="I started re-planning your setup. You can follow it on the workflow page.", intent=intent.value,
                                  route=rec.router_result or {}, workflow_id=wf, status="REQUIRES_REVIEW")
        elif intent == Intent.ACTION:
            out = await _act(ctx, rec, req, tstate)
        elif intent == Intent.GENERAL_CHAT:
            resp = await runtime.call_model(ctx, rec, await plan(TaskClass.SIMPLE_ACTION, ctx, allow_escalation=False), ModelRequest(
                system="You are the creAIve Labs business assistant. Reply in one short, friendly sentence. Never use emojis.",
                messages=[{"role": "user", "content": req.message}], max_tokens=120))
            out = ExecuteResponse(answer=resp.text, intent=intent.value, route=rec.router_result or {}, model=resp.model)
        else:
            # L4 semantic cache for stable business answers (opt-in flag; tenant + knowledge version scoped).
            semantic = intent == Intent.BUSINESS_KNOWLEDGE and ctx.tenant_id and await flags.enabled("cache.semantic", ctx)
            vec = await embed_one(req.message) if semantic else None
            kv = await versions.combined(ctx.tenant_id) if semantic else 0
            if vec is not None:
                hit = await cache.semantic_lookup(ctx.tenant_id, "answer", vec, 0.93, kv)
                if hit:
                    rec.router_result = {**(rec.router_result or {}), "resolved_by": "semantic_cache"}
                    return ExecuteResponse(**{**hit, "trace_id": rec.trace_id, "cost_usd": round(rec.cost_usd, 6)})
            out = await _answer_from_knowledge(ctx, rec, req, intent, tstate, cstate)
            if vec is not None and out.status == "PASS" and out.citations:
                await cache.set("semantic", cache.cache_key("semantic", tenant_id=ctx.tenant_id, scope="answer",
                                                            parts={"q": req.message}, knowledge_version=kv),
                                out.model_dump(exclude={"trace_id", "cost_usd"}), ttl_s=6 * 3600, tenant_id=ctx.tenant_id,
                                scope="answer", knowledge_version=kv, embedding=vec)
        rec.final_result = {"answer": out.answer[:500], "status": out.status, "intent": out.intent}
        rec.status_override = {"PASS": "success", "FAIL": "error", "UNKNOWN": "unknown", "REQUIRES_REVIEW": "requires_review"}[out.status]
        out.trace_id = rec.trace_id
        out.cost_usd = round(rec.cost_usd, 6)
        out.route = rec.router_result or {}
        return out
