"""Planner, verifier and gap agents for business configuration.

Planner: owner intake + trade profile + retrieved claims/playbooks/approved
configs -> PlannerOutput (BusinessBlueprint with ModuleDecisions). Code turns
it into the DSL and the compiler decides; compiler errors go back to the
planner (bounded), escalating the model on repeated failure.
Verifier: an independent model grader of fit (never the only gate).
Gap: a module the catalog lacks becomes a reviewable engineering request.
"""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from ..db.client import db
from ..knowledge import trade_profiles
from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..observability.tracing import span
from ..retrieval.progressive import RetrievalResult
from ..router.model_router import TaskClass
from ..tools import registry
from ..validation import compiler
from ..validation.catalog import MODULES, catalog_text
from ..validation.dsl import PlannerOutput, ValidationReport
from .loop import as_json, run_agent


class Intake(BaseModel):
    business_name: str
    trade: str
    description: str
    hours: str | None = None
    timezone: str = "America/New_York"
    tone: str = "friendly"
    location: str | None = None
    business_url: str | None = None
    owner_prices: dict[str, float] = Field(default_factory=dict)
    answers: dict[str, str] = Field(default_factory=dict)   # owner answers to earlier questions
    # Trade-agnostic classification; filled by classification when available (NAICS code, jurisdiction).
    naics_code: str | None = None
    jurisdiction: dict[str, str] = Field(default_factory=dict)   # country, state, county, city


class PlanResult(BaseModel):
    output: PlannerOutput | None
    config: dict | None
    report: ValidationReport | None
    attempts: int
    error: str | None = None


def _knowledge_block(profile: dict | None, retrieval: RetrievalResult | None) -> str:
    parts = []
    if profile:
        parts.append(f"TRADE PROFILE v{profile['version']} ({profile['status']})\n{as_json(profile['profile'])}")
    if retrieval:
        parts.append("CLAIMS AND EVIDENCE (cite ids)\n" + "\n".join(
            f"- {c.id} | {c.kind} | {c.status or '-'} | {c.content[:300]}" for c in retrieval.evidence))
        if retrieval.conflicts:
            parts.append("CONFLICTS\n" + "\n".join(f"- {c.id}: {c.content[:200]}" for c in retrieval.conflicts))
    return "\n\n".join(parts) or "No trade knowledge is available yet; rely only on the owner's description."


async def plan_business(ctx: RequestContext, rec: TraceRecorder, intake: Intake, *, retrieval: RetrievalResult | None,
                        version: int, previous: dict | None = None, max_attempts: int = 3) -> PlanResult:
    profile = await trade_profiles.latest(intake.trade)
    semi_stable = catalog_text()
    signals: list[str] = [] if profile and profile["status"] == "verified" else ["novel_industry"]
    if retrieval and retrieval.conflicts:
        signals.append("retrieval_conflict")
    feedback = ""
    # Evidence is retrieved once by the workflow and passed in; the planner only
    # gets the validator tool (repeated searching cost time and tokens).
    tools = [registry.get("config.validate")] if retrieval is not None else [registry.get("knowledge.search"), registry.get("config.validate")]
    last: PlanResult | None = None
    for attempt in range(1, max_attempts + 1):
        with span("planner attempt", "agent", attempt=attempt):
            content = (f"OWNER INTAKE\n{as_json(intake.model_dump(exclude={'owner_prices', 'answers'}))}\n\n"
                       + (f"OWNER ANSWERS (authoritative; do not ask these again)\n{as_json(intake.answers)}\n\n" if intake.answers else "")
                       + f"{_knowledge_block(profile, retrieval)}\n\n"
                       + (f"PREVIOUS ATTEMPT FAILED VALIDATION\n{feedback}\nFix every error.\n" if feedback else "")
                       + "Return the plan with emit_result.")
            res = await run_agent(ctx, rec, role="planner", prompt_id="planner", task=TaskClass.PLANNING, user_content=content,
                                  tools=tools, response_model=PlannerOutput, semi_stable=semi_stable, max_steps=4, max_tokens=6000,
                                  signals=tuple(signals + (["validation_failure"] if attempt > 1 else [])))
            if not res.structured:
                last = PlanResult(output=None, config=None, report=None, attempts=attempt, error=res.error or "planner returned nothing")
                feedback = last.error
                continue
            out: PlannerOutput = res.structured
            cfg = compiler.from_planner(out, name=intake.business_name, trade=trade_profiles.slug(intake.trade),
                                        hours=intake.hours, timezone=intake.timezone, tone=intake.tone, version=version,
                                        owner_prices=intake.owner_prices)
            report, _ = await compiler.validate(cfg, ctx, previous=previous)
            last = PlanResult(output=out, config=cfg, report=report, attempts=attempt)
            rec.validation = {"attempt": attempt, "status": report.status, "failures": [c.model_dump() for c in report.failures][:20]}
            if report.status != "FAIL":
                return last
            feedback = report.errors_for_model()
    return last or PlanResult(output=None, config=None, report=None, attempts=max_attempts, error="planning failed")


class VerifierResult(BaseModel):
    fit_score: float = Field(ge=0, le=1)
    uncovered_needs: list[str] = Field(default_factory=list)
    unjustified_modules: list[str] = Field(default_factory=list)
    assumptions_as_facts: list[str] = Field(default_factory=list)
    verdict: Literal["PASS", "REQUIRES_REVIEW"]


async def verify_fit(ctx: RequestContext, rec: TraceRecorder, intake: Intake, config: dict,
                     retrieval: RetrievalResult | None) -> VerifierResult | None:
    content = (f"OWNER DESCRIPTION\n{intake.description}\n\nCONFIGURATION\n{as_json(config)}\n\n"
               + ("SUPPORTING CLAIMS\n" + "\n".join(f"- {c.id}: {c.content[:200]}" for c in retrieval.evidence) if retrieval else ""))
    res = await run_agent(ctx, rec, role="verifier", prompt_id="verifier", task=TaskClass.ANALYSIS, user_content=content,
                          response_model=VerifierResult, max_steps=2, max_tokens=1500, temperature=0)
    return res.structured


class GapSpec(BaseModel):
    module_id: str = Field(pattern=r"^[a-z][a-z0-9_]{2,40}$")
    title: str
    purpose: str
    users: list[str]
    fields: list[dict]
    screens: list[str]
    workflows: list[str]
    acceptance_tests: list[str]


async def request_module(ctx: RequestContext, rec: TraceRecorder, need: str, intake: Intake) -> dict:
    """Specify a missing module for engineers; the business goes live without it meanwhile."""
    if any(need.lower().replace(" ", "_") == m for m in MODULES):
        return {"status": "exists"}
    res = await run_agent(ctx, rec, role="gap", prompt_id="gap", task=TaskClass.PLANNING,
                          user_content=f"Business: {intake.business_name} ({intake.trade}).\nNeed: {need}\nDescription: {intake.description}",
                          response_model=GapSpec, max_steps=3, max_tokens=3000)
    if not res.structured:
        return {"status": "failed", "error": res.error}
    row = (await db().insert("ai_gap_requests", {"tenant_id": ctx.tenant_id, "need": need[:500], "spec": res.structured.model_dump(),
                                                  "status": "open", "trace_id": ctx.trace_id, "workflow_id": ctx.workflow_id}))[0]
    return {"status": "requested", "gap_id": row["id"], "module_id": res.structured.module_id}
