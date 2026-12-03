"""The blueprint-generation agents. Each reads the shared structured state and
returns structured JSON (ids + fields, never prose to other agents).

intake normalizer -> domain modeler -> {operations, ui, growth, compliance} in
parallel -> (code: merge, validate, route errors) -> independent reviewer ->
scenario generator (code simulates)."""
from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from ..agents.loop import as_json, run_agent  # noqa: F401  (as_json re-exported for the pipeline)
from ..agents.planner import Intake
from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..router.model_router import TaskClass
from ..validation.dsl import UnknownItem
from .blueprint import OSAutomation, OSBrand, OSEntity, OSNavGroup, OSPage, OSPhoneAgent, OSWidget
from .compiler import catalog_text

AgentName = Literal["intake", "modeler", "operations", "ui", "growth", "compliance", "reviewer", "scenarios"]


# -- shared structured state ----------------------------------------------------------
class Requirement(BaseModel):
    id: str
    text: str
    kind: Literal["operation", "data", "communication", "money", "people", "compliance"]
    source: Literal["owner", "evidence"] = "owner"
    evidence_ids: list[str] = Field(default_factory=list)


class IntakeOut(BaseModel):
    requirements: list[Requirement]
    owner_terms: dict[str, str] = Field(default_factory=dict)     # generic word -> owner's word
    known_facts: dict[str, str] = Field(default_factory=dict)
    unknown_facts: list[str] = Field(default_factory=list)
    services: list[str] = Field(default_factory=list)


class Workflow(BaseModel):
    id: str
    name: str
    entity: str
    steps: list[str]
    actors: list[str] = Field(default_factory=list)


class DomainModel(BaseModel):
    trade: str = Field(pattern=r"^[a-z][a-z0-9_]{1,40}$")
    trade_label: str
    terms: dict[str, str] = Field(default_factory=dict)          # customer, customers, staff_member, staff
    entities: list[OSEntity]
    workflows: list[Workflow] = Field(default_factory=list)
    coverage: dict[str, list[str]] = Field(default_factory=dict)  # requirement id -> entity ids
    unknowns: list[UnknownItem] = Field(default_factory=list)
    explanations: dict[str, str] = Field(default_factory=dict)


class OperationsOut(BaseModel):
    recurring: list[str] = Field(default_factory=list)
    automations: list[OSAutomation] = Field(default_factory=list)
    phone_agent: OSPhoneAgent
    services: list[str] = Field(default_factory=list)
    explanations: dict[str, str] = Field(default_factory=dict)


class UIOut(BaseModel):
    brand: OSBrand
    pages: list[OSPage]
    nav: list[OSNavGroup]
    home: list[OSWidget]
    explanations: dict[str, str] = Field(default_factory=dict)


class GrowthOut(BaseModel):
    features: list[str] = Field(default_factory=list)
    reasons: dict[str, str] = Field(default_factory=dict)
    automations: list[OSAutomation] = Field(default_factory=list)


class ComplianceOut(BaseModel):
    unknowns: list[UnknownItem] = Field(default_factory=list)
    sensitive_fields: list[str] = Field(default_factory=list)     # "entity.field"
    phone_never: list[str] = Field(default_factory=list)


class ReviewIssue(BaseModel):
    agent: Literal["modeler", "operations", "ui", "growth", "compliance"]
    problem: str


class ReviewOut(BaseModel):
    fit_score: float = Field(ge=0, le=1)
    uncovered_requirements: list[str] = Field(default_factory=list)
    unnecessary: list[str] = Field(default_factory=list)
    assumptions_as_facts: list[str] = Field(default_factory=list)
    issues: list[ReviewIssue] = Field(default_factory=list)
    verdict: Literal["PASS", "FAIL"]


class ScenarioStep(BaseModel):
    op: Literal["create", "update", "set_status"]
    entity: str | None = None
    alias: str | None = None
    target: str | None = None
    data: dict = Field(default_factory=dict)
    status: str | None = None


class ScenarioExpect(BaseModel):
    kind: Literal["status", "flag", "automation", "recurrence", "count"]
    target: str | None = None
    value: str | None = None
    count: int | None = None


class Scenario(BaseModel):
    name: str
    actor: Literal["owner", "staff", "caller"] = "owner"
    steps: list[ScenarioStep]
    expect: list[ScenarioExpect] = Field(default_factory=list)


class ScenariosOut(BaseModel):
    scenarios: list[Scenario]


# -- agent calls ------------------------------------------------------------------------
def _owner(intake: Intake) -> str:
    d = intake.model_dump(exclude={"owner_prices", "answers"})
    out = f"OWNER INTAKE\n{as_json(d)}"
    if intake.owner_prices:
        out += f"\nOWNER PRICES\n{as_json(intake.owner_prices)}"
    if intake.answers:
        out += f"\nOWNER ANSWERS (authoritative; never ask these again)\n{as_json(intake.answers)}"
    return out


def _fix(errors: list[str]) -> str:
    return ("\n\nYOUR PREVIOUS OUTPUT FAILED THESE CHECKS. Fix every one and return the complete output again:\n- " + "\n- ".join(errors[:30])) if errors else ""


async def _call(ctx, rec, agent: AgentName, task: TaskClass, content: str, model: type[BaseModel], *, max_tokens: int, escalate: bool = False):
    for attempt in (0, 1):   # a malformed answer is retried once on the next model tier
        res = await run_agent(ctx, rec, role="planner" if agent != "reviewer" else "verifier", prompt_id=f"os_{agent}", task=task,
                              user_content=content + "\n\nReturn the result with emit_result.", response_model=model,
                              semi_stable=catalog_text(), max_steps=3, max_tokens=max_tokens,
                              signals=("validation_failure",) if (escalate or attempt) else (), temperature=0 if agent == "reviewer" else 0.2)
        if res.structured:
            return res.structured
    raise AgentFailed(agent, res.error or "no structured output")


class AgentFailed(Exception):
    def __init__(self, agent: str, error: str):
        super().__init__(f"{agent}: {error}")
        self.agent = agent


async def normalize_intake(ctx: RequestContext, rec: TraceRecorder, intake: Intake) -> IntakeOut:
    return await _call(ctx, rec, "intake", TaskClass.EXTRACTION, _owner(intake), IntakeOut, max_tokens=2500)


async def model_domain(ctx, rec, intake: Intake, norm: IntakeOut, knowledge: str, errors: list[str], escalate=False) -> DomainModel:
    content = f"{_owner(intake)}\n\nREQUIREMENTS\n{as_json(norm.model_dump())}\n\nKNOWLEDGE (cite claim ids in evidence)\n{knowledge}{_fix(errors)}"
    return await _call(ctx, rec, "modeler", TaskClass.PLANNING, content, DomainModel, max_tokens=9000, escalate=escalate)


def _model_block(dm: DomainModel, norm: IntakeOut) -> str:
    return f"DOMAIN MODEL\n{as_json(dm.model_dump(exclude={'explanations'}))}\n\nREQUIREMENTS\n{as_json([r.model_dump() for r in norm.requirements])}"


async def operations(ctx, rec, intake, norm, dm, errors, escalate=False) -> OperationsOut:
    content = f"{_owner(intake)}\n\n{_model_block(dm, norm)}{_fix(errors)}"
    return await _call(ctx, rec, "operations", TaskClass.PLANNING, content, OperationsOut, max_tokens=4000, escalate=escalate)


async def ui(ctx, rec, intake, norm, dm, errors, escalate=False) -> UIOut:
    content = f"BUSINESS: {intake.business_name} ({intake.trade})\n{intake.description}\n\n{_model_block(dm, norm)}{_fix(errors)}"
    return await _call(ctx, rec, "ui", TaskClass.PLANNING, content, UIOut, max_tokens=4000, escalate=escalate)


async def growth(ctx, rec, intake, norm, dm, errors, escalate=False) -> GrowthOut:
    content = f"{_owner(intake)}\n\n{_model_block(dm, norm)}{_fix(errors)}"
    return await _call(ctx, rec, "growth", TaskClass.GENERATION if not escalate else TaskClass.PLANNING, content, GrowthOut, max_tokens=2500)


async def compliance(ctx, rec, intake, norm, dm, knowledge: str, errors, escalate=False) -> ComplianceOut:
    content = f"{_owner(intake)}\n\n{_model_block(dm, norm)}\n\nEVIDENCE\n{knowledge}{_fix(errors)}"
    return await _call(ctx, rec, "compliance", TaskClass.EXTRACTION if not escalate else TaskClass.PLANNING, content, ComplianceOut, max_tokens=2500)


async def review(ctx, rec, intake: Intake, norm: IntakeOut, blueprint: dict) -> ReviewOut:
    slim = {k: blueprint.get(k) for k in ("trade_label", "terms", "entities", "pages", "nav", "home", "automations", "features", "phone_agent", "unknowns")}
    content = (f"OWNER'S OWN DESCRIPTION\n{intake.description}\n\nREQUIREMENTS\n{as_json([r.model_dump() for r in norm.requirements])}\n\n"
               f"BLUEPRINT\n{as_json(slim)}")
    return await _call(ctx, rec, "reviewer", TaskClass.ANALYSIS, content, ReviewOut, max_tokens=2500)


async def scenarios(ctx, rec, intake: Intake, blueprint: dict) -> ScenariosOut:
    slim = {k: blueprint.get(k) for k in ("entities", "automations")}
    content = f"BUSINESS: {intake.business_name} ({intake.trade}), {intake.location or ''}\n{intake.description}\n\nBLUEPRINT\n{as_json(slim)}"
    return await _call(ctx, rec, "scenarios", TaskClass.GENERATION, content, ScenariosOut, max_tokens=4000)
