"""Admin API for the AI Control Center (/ai pages). Admin + two-factor only.

Every KPI endpoint accepts a window and returns the numbers plus the keys
needed to drill down: KPI -> trend (timeseries) -> breakdown (dimension) ->
runs (traces list with the same filter) -> trace (spans, evidence, tools,
tokens, cost) -> root cause (failing span / validator check)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from .. import flags as flagmod
from ..caching.store import Stats
from ..db.client import db, in_list
from ..gateway.auth import authenticate, require_admin
from ..knowledge import claims as claim_store
from ..models.registry import registry
from ..prompts import registry as prompt_registry
from ..runtime import breaker
from ..tools import registry as tool_registry
from ..workflows import engine

router = APIRouter(prefix="/v1/admin")
WINDOWS = {"1h": 1, "6h": 6, "24h": 24, "7d": 168, "30d": 720}


async def admin(request: Request, feature: str):
    ctx = await authenticate(request, f"admin.{feature}")
    require_admin(ctx)
    return ctx


def window(w: str) -> tuple[str, str, str]:
    hours = WINDOWS.get(w, 24)
    to = datetime.now(timezone.utc)
    frm = to - timedelta(hours=hours)
    bucket = "minute" if hours <= 1 else "hour" if hours <= 48 else "day"
    return frm.isoformat(), to.isoformat(), bucket


def _num(x, default=0.0) -> float:
    return float(x) if x is not None else default


@router.post("/sync")
async def sync(request: Request):
    """Mirror code-defined registries (models, prompts, tools) into the database."""
    await admin(request, "sync")
    await db().upsert("ai_models", registry.seed_rows(), on_conflict="model_id")
    await db().upsert("ai_prompts", prompt_registry.db_rows(), on_conflict="prompt_id,version")
    await db().upsert("ai_tools", tool_registry.db_rows(), on_conflict="tool_id")
    return {"models": len(registry.seed_rows()), "prompts": len(prompt_registry.db_rows()), "tools": len(tool_registry.db_rows())}


@router.get("/overview")
async def overview(request: Request, w: str = "24h"):
    await admin(request, "overview")
    frm, to, bucket = window(w)
    series = await db().rpc("ai_metrics_timeseries", {"p_from": frm, "p_to": to, "p_bucket": bucket})
    by_model = await db().rpc("ai_metrics_breakdown", {"p_from": frm, "p_to": to, "p_dim": "model"})
    by_feature = await db().rpc("ai_metrics_breakdown", {"p_from": frm, "p_to": to, "p_dim": "feature"})
    agents = await db().rpc("ai_span_stats", {"p_from": frm, "p_to": to, "p_kind": "agent"})
    tools = await db().rpc("ai_span_stats", {"p_from": frm, "p_to": to, "p_kind": "tool"})
    retrieval = await db().rpc("ai_span_stats", {"p_from": frm, "p_to": to, "p_kind": "retrieval"})
    req = sum(r["requests"] for r in series)
    ok = sum(r["successes"] for r in series)
    hours = WINDOWS.get(w, 24)
    totals = {
        "requests": req, "success_rate": round(ok / req, 4) if req else None,
        "errors": sum(r["errors"] for r in series), "rejected": sum(r["rejected"] for r in series),
        "requests_per_min": round(req / (hours * 60), 3), "requests_per_sec": round(req / (hours * 3600), 4),
        "input_tokens": sum(r["input_tokens"] for r in series), "cached_tokens": sum(r["cached_tokens"] for r in series),
        "output_tokens": sum(r["output_tokens"] for r in series), "cost_usd": round(sum(_num(r["cost_usd"]) for r in series), 4),
        "p50_ms": _weighted(series, "p50_ms"), "p95_ms": max((_num(r["p95_ms"]) for r in series), default=None),
        "p99_ms": max((_num(r["p99_ms"]) for r in series), default=None),
        "fallbacks": sum(r["fallbacks"] for r in by_model), "escalations": sum(r["escalations"] for r in by_model),
        "retries": sum(r["retries"] for r in by_model),
    }
    totals["tokens_per_request"] = round((totals["input_tokens"] + totals["output_tokens"]) / req, 1) if req else None
    totals["cost_per_hour"] = round(totals["cost_usd"] / hours, 4)
    totals["cache_hit_rate_tokens"] = round(totals["cached_tokens"] / totals["input_tokens"], 4) if totals["input_tokens"] else None
    outcomes = await db().select("ai_outcomes", "outcome,success", {"created_at": f"gte.{frm}"}, limit=5000)
    ok_outcomes = sum(1 for o in outcomes if o["success"])
    totals["cost_per_successful_outcome"] = round(totals["cost_usd"] / ok_outcomes, 4) if ok_outcomes else None
    pp = [o for o in outcomes if o["outcome"] == "perfect_provision"]
    return {"window": w, "bucket": bucket, "totals": totals, "series": series, "by_model": by_model, "by_feature": by_feature[:15],
            "agents": agents[:15], "tools": tools[:20], "retrieval": retrieval[:10],
            "outcomes": {"successful": ok_outcomes, "total": len(outcomes),
                         "perfect_provision_rate": round(sum(o["success"] for o in pp) / len(pp), 4) if pp else None},
            "approvals_pending": await db().count("ai_approvals", {"status": "eq.pending"}),
            "gap_requests_open": await db().count("ai_gap_requests", {"status": "eq.open"}),
            "circuit": {p: {"open": not breaker.allow(p)} for p in ("anthropic", "openai", "gemini")},
            "cache": {"hits": Stats.hits, "misses": Stats.misses}}


def _weighted(series: list[dict], key: str):
    tot = sum(r["requests"] for r in series)
    return round(sum(_num(r[key]) * r["requests"] for r in series) / tot, 1) if tot else None


@router.get("/timeseries")
async def timeseries(request: Request, w: str = "24h", feature: str | None = None, model: str | None = None, tenant: str | None = None):
    await admin(request, "timeseries")
    frm, to, bucket = window(w)
    return await db().rpc("ai_metrics_timeseries", {"p_from": frm, "p_to": to, "p_bucket": bucket, "p_feature": feature,
                                                    "p_model": model, "p_tenant": tenant})


@router.get("/breakdown")
async def breakdown(request: Request, dim: Literal["model", "provider", "feature", "task_type", "tenant", "status", "prompt"] = "model",
                    w: str = "24h"):
    await admin(request, "breakdown")
    frm, to, _ = window(w)
    return await db().rpc("ai_metrics_breakdown", {"p_from": frm, "p_to": to, "p_dim": dim})


@router.get("/spans")
async def span_stats(request: Request, kind: str = "tool", w: str = "24h"):
    await admin(request, "spans")
    frm, to, _ = window(w)
    return await db().rpc("ai_span_stats", {"p_from": frm, "p_to": to, "p_kind": kind})


@router.get("/traces")
async def traces(request: Request, w: str = "24h", status: str | None = None, feature: str | None = None, model: str | None = None,
                 tenant: str | None = None, workflow: str | None = None, task_type: str | None = None, min_ms: int | None = None,
                 limit: int = 50, offset: int = 0):
    await admin(request, "traces")
    frm, _, _ = window(w)
    f = {"created_at": f"gte.{frm}"}
    for col, val in (("status", status), ("feature", feature), ("model", model), ("tenant_id", tenant), ("workflow_id", workflow),
                     ("task_type", task_type)):
        if val:
            f[col] = f"eq.{val}"
    if min_ms:
        f["latency_ms"] = f"gte.{min_ms}"
    rows = await db().select("ai_traces", "trace_id,created_at,feature,task_type,status,model,provider,latency_ms,input_tokens,"
                                          "cached_input_tokens,output_tokens,cost_usd,retries,fallbacks,escalations,tenant_id,workflow_id,error,"
                                          "business_outcome,user_feedback", f, order="created_at.desc", limit=min(limit, 200), offset=offset)
    return {"rows": rows, "count": await db().count("ai_traces", f)}


@router.get("/traces/{trace_id}")
async def trace_detail(request: Request, trace_id: str):
    await admin(request, "trace")
    t = await db().one("ai_traces", "*", {"trace_id": f"eq.{trace_id}"})
    if not t:
        raise HTTPException(404, "trace not found")
    spans = await db().select("ai_spans", "*", {"trace_id": f"eq.{trace_id}"}, order="started_at.asc", limit=500)
    claims = await claim_store.with_evidence(t.get("retrieved_claim_ids") or [])
    fb = await db().select("ai_feedback", "*", {"trace_id": f"eq.{trace_id}"})
    oc = await db().select("ai_outcomes", "*", {"trace_id": f"eq.{trace_id}"})
    root = next((s for s in spans if s["status"] == "error"), None)
    return {"trace": t, "spans": spans, "claims": claims, "feedback": fb, "outcomes": oc,
            "root_cause": {"span": root["name"], "kind": root["kind"], "error": (root.get("attributes") or {}).get("error")} if root
            else ({"validation": t.get("validation")} if t.get("validation") and t["status"] != "success" else None)}


@router.get("/models")
async def models(request: Request, w: str = "7d"):
    await admin(request, "models")
    await registry.refresh(force=True)
    frm, to, _ = window(w)
    stats = {r["key"]: r for r in await db().rpc("ai_metrics_breakdown", {"p_from": frm, "p_to": to, "p_dim": "model"})}
    evals = await db().select("ai_eval_runs", "candidate,metrics,status,created_at", {}, order="created_at.desc", limit=50)
    rows = []
    for m in registry.all():
        s = stats.get(m.model_id, {})
        n = s.get("requests") or 0
        rows.append({"model_id": m.model_id, "provider": m.provider, "tier": m.reasoning_class, "enabled": m.enabled,
                     "pricing_verified": m.pricing_verified, "input_cost": m.input_cost, "output_cost": m.output_cost,
                     "requests": n, "success_rate": round(s["successes"] / n, 4) if n else None, "p50_ms": s.get("p50_ms"),
                     "p95_ms": s.get("p95_ms"), "tokens": (s.get("input_tokens") or 0) + (s.get("output_tokens") or 0),
                     "cost_usd": s.get("cost_usd"), "fallbacks": s.get("fallbacks"), "escalations": s.get("escalations")})
    return {"models": rows, "prompts": await db().rpc("ai_metrics_breakdown", {"p_from": frm, "p_to": to, "p_dim": "prompt"}),
            "evals": evals}


@router.get("/rag")
async def rag(request: Request, w: str = "7d"):
    await admin(request, "rag")
    frm, to, _ = window(w)
    spans = await db().select("ai_spans", "output,duration_ms,started_at", {"kind": "eq.retrieval", "name": "eq.hierarchical retrieval",
                                                                            "started_at": f"gte.{frm}"}, order="started_at.desc", limit=2000)
    outs = [s["output"] for s in spans if isinstance(s.get("output"), dict)]
    n = len(outs)
    levels: dict[str, int] = {}
    for o in outs:
        levels[o.get("stopped_at") or "insufficient"] = levels.get(o.get("stopped_at") or "insufficient", 0) + 1
    claims_by_status = {st: await db().count("kb_claims", {"status": f"eq.{st}"}) for st in
                        ("VERIFIED", "OWNER_CONFIRMED", "INFERRED", "CONFLICTED", "UNKNOWN", "EXPIRED")}
    sources = await db().select("kb_sources", "source_type", {}, limit=10000)
    src_dist: dict[str, int] = {}
    for s in sources:
        src_dist[s["source_type"]] = src_dist.get(s["source_type"], 0) + 1
    profiles = await db().select("kb_trade_profiles", "trade,version,status,confidence,created_at", {}, order="created_at.desc", limit=200)
    lat = sorted(s["duration_ms"] for s in spans)
    return {"retrievals": n,
            "sufficient_rate": round(sum(1 for o in outs if o.get("sufficient")) / n, 4) if n else None,
            "web_research_rate": round(sum(1 for o in outs if "L7_web_research" in (o.get("levels_visited") or [])) / n, 4) if n else None,
            "unknown_rate": round(sum(1 for o in outs if o.get("unknown_predicates")) / n, 4) if n else None,
            "conflict_rate": round(sum(1 for o in outs if o.get("conflicts")) / n, 4) if n else None,
            "avg_evidence": round(sum(len(o.get("evidence") or []) for o in outs) / n, 2) if n else None,
            "cache_hit_rate": round(sum(1 for o in outs if o.get("from_cache")) / n, 4) if n else None,
            "stopped_at": levels, "latency_p50_ms": lat[len(lat) // 2] if lat else None,
            "latency_p95_ms": lat[int(len(lat) * 0.95)] if lat else None, "latency_hist": _hist(lat),
            "claims_by_status": claims_by_status, "source_types": src_dist,
            "trade_coverage": profiles, "documents": await db().count("kb_documents", {})}


def _hist(values: list[float], buckets=(50, 100, 250, 500, 1000, 2500, 5000, 10000)) -> list[dict]:
    out, lo = [], 0
    for b in buckets:
        out.append({"le": b, "count": sum(1 for v in values if lo < v <= b)})
        lo = b
    out.append({"le": None, "count": sum(1 for v in values if v > buckets[-1])})
    return out


@router.get("/claims")
async def claims(request: Request, status: str | None = None, trade: str | None = None, scope: str | None = None, limit: int = 100):
    await admin(request, "claims")
    f = {}
    for col, val in (("status", status), ("trade", trade), ("scope", scope)):
        if val:
            f[col] = f"eq.{val}"
    rows = await db().select("kb_claims", "id,statement,predicate,object_value,status,confidence,scope,trade,tenant_id,last_verified,updated_at",
                             f, order="updated_at.desc", limit=min(limit, 500))
    return rows


@router.get("/claims/{claim_id}")
async def claim_detail(request: Request, claim_id: str):
    await admin(request, "claim")
    rows = await claim_store.with_evidence([claim_id])
    if not rows:
        raise HTTPException(404, "claim not found")
    return rows[0]


@router.get("/sources")
async def sources(request: Request, source_type: str | None = None, limit: int = 100):
    await admin(request, "sources")
    f = {"source_type": f"eq.{source_type}"} if source_type else {}
    return await db().select("kb_sources", "id,source_type,url,title,publisher,retrieved_at,trade,content_hash,freshness_score",
                             f, order="retrieved_at.desc", limit=min(limit, 500))


@router.get("/workflows")
async def workflows(request: Request, status: str | None = None, limit: int = 50):
    await admin(request, "workflows")
    f = {"status": f"eq.{status}"} if status else {}
    runs = await db().select("wf_runs", "id,workflow_type,tenant_id,status,current_step,attempts,trace_id,error,created_at,updated_at,finished_at",
                             f, order="created_at.desc", limit=min(limit, 200))
    return {"runs": runs, "counts": {s: await db().count("wf_runs", {"status": f"eq.{s}"})
                                     for s in ("pending", "running", "waiting", "succeeded", "failed", "requires_review")}}


@router.post("/workflows/dispatch")
async def workflows_dispatch(request: Request):
    await admin(request, "dispatch")
    return await engine.dispatch(budget_s=200)


@router.get("/incidents")
async def incidents(request: Request, w: str = "24h"):
    await admin(request, "incidents")
    frm, _, _ = window(w)
    errs = await db().select("ai_traces", "trace_id,created_at,feature,model,error,status", {"created_at": f"gte.{frm}", "status": "in.(error,rejected)"},
                             order="created_at.desc", limit=500)
    groups: dict[str, dict] = {}
    for e in errs:
        key = (e.get("error") or e["status"])[:120]
        g = groups.setdefault(key, {"error": key, "count": 0, "features": set(), "latest": e["created_at"], "example_trace": e["trace_id"]})
        g["count"] += 1
        g["features"].add(e["feature"])
    wf_failed = await db().select("wf_runs", "id,workflow_type,error,updated_at", {"status": "in.(failed,requires_review)", "updated_at": f"gte.{frm}"},
                                  order="updated_at.desc", limit=50)
    return {"errors": sorted(({**g, "features": sorted(g["features"])} for g in groups.values()), key=lambda g: -g["count"]),
            "workflows": wf_failed, "circuit": {p: {"open": not breaker.allow(p)} for p in ("anthropic", "openai", "gemini")}}


@router.get("/flags")
async def get_flags(request: Request):
    await admin(request, "flags")
    return await flagmod.all_flags()


class FlagIn(BaseModel):
    key: str = Field(pattern=r"^[a-z0-9_.\-]{2,120}$")
    description: str = ""
    mode: Literal["off", "internal", "tenants", "percent", "full"]
    tenant_ids: list[str] = Field(default_factory=list)
    percent: int = Field(default=0, ge=0, le=100)
    variant: dict = Field(default_factory=dict)


@router.put("/flags")
async def put_flag(request: Request, body: FlagIn):
    ctx = await admin(request, "flags.write")
    await db().upsert("ai_feature_flags", {**body.model_dump(), "updated_by": ctx.email, "updated_at": datetime.now(timezone.utc).isoformat()},
                      on_conflict="key")
    flagmod.reset_cache()
    return {"ok": True}


@router.get("/evals")
async def evals(request: Request, limit: int = 50):
    await admin(request, "evals")
    runs = await db().select("ai_eval_runs", "id,dataset_id,dataset_version,candidate,status,metrics,gate,git_sha,trigger,created_at",
                             {}, order="created_at.desc", limit=limit)
    return {"runs": runs, "datasets": await db().select("ai_eval_datasets", "*", {}, order="dataset_id.asc")}


@router.get("/evals/{run_id}")
async def eval_detail(request: Request, run_id: str):
    await admin(request, "eval")
    run = await db().one("ai_eval_runs", "*", {"id": f"eq.{run_id}"})
    results = await db().select("ai_eval_results", "case_id,passed,metrics,output,error,trace_id", {"run_id": f"eq.{run_id}"})
    cases = {c["id"]: c for c in await db().select("ai_eval_cases", "id,case_key,input,expected", {"id": in_list([r["case_id"] for r in results])})} if results else {}
    return {"run": run, "results": [{**r, "case": cases.get(r["case_id"])} for r in results]}


@router.get("/research")
async def research_overview(request: Request, w: str = "30d"):
    await admin(request, "research")
    frm, to, _ = window(w)
    workers = await db().select("ai_spans", "name,duration_ms,status,output,started_at", {"kind": "eq.agent", "name": "eq.research orchestrator",
                                                                                         "started_at": f"gte.{frm}"}, order="started_at.desc", limit=100)
    return {"runs": workers, "gap_requests": await db().select("ai_gap_requests", "*", {}, order="created_at.desc", limit=50),
            "cost": await db().rpc("ai_metrics_breakdown", {"p_from": frm, "p_to": to, "p_dim": "feature"})}


@router.get("/cost")
async def cost(request: Request, w: str = "7d", dim: Literal["model", "feature", "tenant", "task_type", "provider", "prompt"] = "feature"):
    await admin(request, "cost")
    frm, to, bucket = window(w)
    rows = await db().rpc("ai_metrics_breakdown", {"p_from": frm, "p_to": to, "p_dim": dim})
    usage = await db().select("ai_usage_daily", "*", {"day": f"gte.{frm[:10]}"}, order="day.asc", limit=5000)
    outcomes = await db().select("ai_outcomes", "outcome,success,tenant_id", {"created_at": f"gte.{frm}"}, limit=5000)
    per_outcome: dict[str, int] = {}
    for o in outcomes:
        if o["success"]:
            per_outcome[o["outcome"]] = per_outcome.get(o["outcome"], 0) + 1
    total = sum(_num(r["cost_usd"]) for r in rows)
    return {"breakdown": rows, "usage_daily": usage, "series": await db().rpc("ai_metrics_timeseries", {"p_from": frm, "p_to": to, "p_bucket": bucket}),
            "total_cost_usd": round(total, 4), "successful_outcomes": per_outcome,
            "cost_per_successful_outcome": {k: round(total / v, 4) for k, v in per_outcome.items() if v}}


@router.get("/budgets")
async def budgets(request: Request):
    await admin(request, "budgets")
    return await db().select("ai_budgets", "*", {}, limit=500)


class BudgetIn(BaseModel):
    tenant_id: str
    daily_token_limit: int | None = None
    daily_cost_limit_usd: float | None = None
    monthly_cost_limit_usd: float | None = None


@router.put("/budgets")
async def put_budget(request: Request, body: BudgetIn):
    await admin(request, "budgets.write")
    await db().upsert("ai_budgets", {**body.model_dump(), "updated_at": datetime.now(timezone.utc).isoformat()}, on_conflict="tenant_id")
    return {"ok": True}


class DocIn(BaseModel):
    doc_type: Literal["playbook", "product", "faq", "config_example"]
    title: str = Field(max_length=200)
    content: str = Field(min_length=20, max_length=200_000)
    trade: str | None = None
    replace_key: str | None = None


@router.post("/knowledge/documents")
async def ingest_document(request: Request, body: DocIn):
    await admin(request, "knowledge.ingest")
    from ..knowledge import documents
    rows = await documents.ingest(body.doc_type, body.title, body.content, trade=body.trade, replace_key=body.replace_key)
    return {"chunks": len(rows)}


class ResearchIn(BaseModel):
    trade: str
    location: str | None = None
    workers: list[Literal["trade", "regulatory", "workflow"]] = Field(default_factory=lambda: ["trade", "workflow", "regulatory"])


@router.post("/research")
async def start_research(request: Request, body: ResearchIn):
    ctx = await admin(request, "research.start")
    run = await engine.start("trade_research", body.model_dump(), tenant_id=None)
    return {"workflow_id": run["id"]}


@router.get("/tools")
async def tools(request: Request, w: str = "7d"):
    await admin(request, "tools")
    frm, to, _ = window(w)
    stats = {r["name"].removeprefix("tool "): r for r in await db().rpc("ai_span_stats", {"p_from": frm, "p_to": to, "p_kind": "tool"})}
    denied = await db().select("ai_spans", "name,attributes", {"kind": "eq.tool", "started_at": f"gte.{frm}"}, limit=5000)
    denials: dict[str, int] = {}
    for s in denied:
        if (s.get("attributes") or {}).get("error.kind") == "permission_denied":
            denials[s["name"].removeprefix("tool ")] = denials.get(s["name"].removeprefix("tool "), 0) + 1
    rows = []
    for t in tool_registry.all_tools():
        st = stats.get(t.tool_id) or stats.get(t.name) or {}
        rows.append({"tool_id": t.tool_id, "domain": t.domain, "risk": t.risk_level, "read_only": t.read_only,
                     "requires_confirmation": t.requires_confirmation, "roles": list(t.roles), "calls": st.get("calls", 0),
                     "errors": st.get("errors", 0), "p50_ms": st.get("p50_ms"), "p95_ms": st.get("p95_ms"),
                     "permission_denied": denials.get(t.tool_id, 0), "timeout_ms": t.timeout_ms})
    return {"tools": rows, "discovery": stats.get("discovery") or next((v for k, v in stats.items() if "discovery" in k), None)}


@router.get("/flows")
async def flows(request: Request, w: str = "24h"):
    """Request flow for the Sankey: task type -> model (or 'no model' for SQL-first answers)."""
    await admin(request, "flows")
    frm, _, _ = window(w)
    rows = await db().select("ai_traces", "task_type,model", {"created_at": f"gte.{frm}"}, limit=10000)
    agg: dict[tuple[str, str], int] = {}
    for r in rows:
        k = (r.get("task_type") or "passthrough", r.get("model") or "no model (code)")
        agg[k] = agg.get(k, 0) + 1
    return [{"from": a, "to": b, "value": v} for (a, b), v in sorted(agg.items(), key=lambda kv: -kv[1])[:30]]



class ResumeIn(BaseModel):
    from_step: str = Field(pattern=r"^[a-z_]{2,40}$")


@router.post("/workflows/{run_id}/resume")
async def resume_workflow(request: Request, run_id: str, body: ResumeIn):
    """Re-run a stopped workflow from one step (after an owner answer or a fix).
    Earlier steps stay checkpointed; this step and later ones run again."""
    await admin(request, "workflows.resume")
    run = await db().one("wf_runs", "*", {"id": f"eq.{run_id}"})
    if not run:
        raise HTTPException(404, "workflow not found")
    names = [s.name for s in engine.definitions()[run["workflow_type"]].steps]
    if body.from_step not in names:
        raise HTTPException(400, f"unknown step; steps are {names}")
    later = names[names.index(body.from_step):]
    await engine.reset_steps(run, later)
    await db().update("wf_runs", {"status": "pending", "error": None, "finished_at": None, "lease_owner": None, "lease_until": None,
                                  "next_run_at": datetime.now(timezone.utc).isoformat()}, {"id": f"eq.{run_id}"}, returning=False)
    return await engine.run_now(run_id, budget_s=200)


@router.get("/reliability")
async def reliability(request: Request, days: int = 30):
    """Release and runtime reliability: replay runs, calibration + selective answering per task,
    autonomy, voice latency SLOs, recent audited decisions."""
    from datetime import datetime, timedelta, timezone as tz
    from ..reliability import calibration
    from ..reliability.decisions import POLICIES, gate, selective_metrics
    await admin(request, "reliability")
    since = (datetime.now(tz.utc) - timedelta(days=days)).isoformat()
    runs = await db().select("ai_replay_runs", "id,created_at,git_sha,change_kind,datasets,metrics,passed,gates", order="created_at.desc", limit=20)
    tasks = []
    for t in POLICIES:
        rows = await db().select("ai_predictions", "decision,correct,evidence_band", {"task_type": f"eq.{t}", "created_at": f"gte.{since}", "fixture": "is.false"}, limit=5000)
        sel = selective_metrics([{**r, "confident": r.get("evidence_band") == "HIGH"} for r in rows])
        cal = await calibration.task_metrics(t)
        tasks.append({"task_type": t, "predictions": len(rows), "selective": sel, "gate": gate(t, sel), "calibration": cal})
    autonomy = await db().select("ai_autonomy", "tenant_id,action,mode,updated_at,updated_by,evidence", order="updated_at.desc", limit=200)
    voice = {g: await db().rpc("voice_latency", {"p_from": since, "p_group": g}) for g in ("tenant", "agent", "model", "region")}
    decisions = await db().select("ai_decisions", "id,created_at,tenant_id,actor,action,mode,decision,signal,evidence,summary,tool,validation,outcome,record_id",
                                  order="created_at.desc", limit=100)
    return {"runs": runs, "tasks": tasks, "autonomy": autonomy, "voice": voice, "decisions": decisions,
            "thresholds": {"min_calibration_n": calibration.MIN_CALIBRATION_N, "max_ece": calibration.MAX_ECE_FOR_DISPLAY, "voice_first_response_ms": 800}}
