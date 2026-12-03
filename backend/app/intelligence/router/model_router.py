"""Model routing and cascading (sections 23 and 34).

Code first, then the cheapest capable tier, escalating only on explicit
signals: retrieval conflict, low evidence confidence, novel industry,
regulatory ambiguity, high-risk operation, repeated validation failure,
grader failure, complex multi-step planning, high-value operation. Never on
message length alone, and never because a model is newest: tier defaults are
the models proven in production until evals promote another via the
`model.tier.<tier>` flag.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum

from .. import flags
from ..models import providers as prov
from ..models.registry import ModelSpec, registry
from ..observability.context import RequestContext


class TaskClass(str, Enum):
    ROUTING = "ROUTING"
    SIMPLE_ACTION = "SIMPLE_ACTION"
    TENANT_QA = "TENANT_QA"
    CUSTOMER_KNOWLEDGE = "CUSTOMER_KNOWLEDGE"
    EXTRACTION = "EXTRACTION"
    GENERATION = "GENERATION"
    RAG_QA = "RAG_QA"
    ANALYSIS = "ANALYSIS"
    PLANNING = "PLANNING"
    COMPLEX_PLANNING = "COMPLEX_PLANNING"
    RESEARCH = "RESEARCH"
    VISION = "VISION"
    PASSTHROUGH = "PASSTHROUGH"


TIERS = ("small", "medium", "large")
TIER_FOR_TASK = {
    TaskClass.ROUTING: "small", TaskClass.SIMPLE_ACTION: "small", TaskClass.TENANT_QA: "small",
    TaskClass.CUSTOMER_KNOWLEDGE: "small", TaskClass.EXTRACTION: "small", TaskClass.GENERATION: "small",
    TaskClass.RAG_QA: "medium", TaskClass.ANALYSIS: "medium", TaskClass.PLANNING: "medium",
    TaskClass.COMPLEX_PLANNING: "medium", TaskClass.RESEARCH: "medium", TaskClass.VISION: "medium",
    TaskClass.PASSTHROUGH: "small",
}
DEFAULT_TIER_MODEL = {"small": "claude-haiku-4-5-20251001", "medium": "claude-sonnet-4-6", "large": "claude-opus-4-7"}

# Signals that start one tier higher (the rest only escalate after a failure).
UPFRONT_ESCALATION = {"novel_industry", "regulatory_ambiguity", "high_risk_operation", "high_value_operation",
                      "complex_multi_step_planning", "critical_conflict"}
ESCALATION_SIGNALS = UPFRONT_ESCALATION | {"retrieval_conflict", "low_evidence_confidence", "validation_failure",
                                           "grader_failure"}


@dataclass
class RoutePlan:
    task: TaskClass
    tier: str
    primary: str
    escalation_chain: list[str] = field(default_factory=list)
    fallbacks: dict[str, list[str]] = field(default_factory=dict)
    reasons: list[str] = field(default_factory=list)

    def as_dict(self) -> dict:
        return {"task": self.task.value, "tier": self.tier, "primary": self.primary,
                "escalation_chain": self.escalation_chain, "fallbacks": self.fallbacks, "reasons": self.reasons}


def _usable(spec: ModelSpec | None, needs_vision: bool, needs_tools: bool) -> bool:
    return bool(spec and spec.enabled and prov.available(spec.provider)
                and (spec.vision_support or not needs_vision) and (spec.tool_support or not needs_tools))


async def _tier_model(tier: str, ctx: RequestContext | None, needs_vision: bool, needs_tools: bool) -> str | None:
    v = await flags.variant(f"model.tier.{tier}", ctx)
    for candidate in ([v["model"]] if v and v.get("model") else []) + [DEFAULT_TIER_MODEL[tier]]:
        if _usable(registry.get(candidate), needs_vision, needs_tools):
            return registry.resolve(candidate)
    for spec in registry.by_class(tier):
        if _usable(spec, needs_vision, needs_tools):
            return spec.model_id
    return None


def _fallbacks(model_id: str, needs_vision: bool, needs_tools: bool) -> list[str]:
    spec = registry.get(model_id)
    if not spec:
        return []
    return [m.model_id for m in registry.by_class(spec.reasoning_class)
            if m.provider != spec.provider and _usable(m, needs_vision, needs_tools)]


async def plan(task: TaskClass, ctx: RequestContext | None = None, *, hint_model: str | None = None,
               signals: list[str] | tuple = (), needs_vision: bool = False, needs_tools: bool = False,
               allow_escalation: bool = True) -> RoutePlan:
    await registry.refresh()
    reasons: list[str] = []
    if hint_model:
        override = await flags.variant(f"model.override.{registry.resolve(hint_model)}", ctx)
        primary = registry.resolve(override["model"]) if override and override.get("model") else registry.resolve(hint_model)
        if override:
            reasons.append(f"flag override {hint_model} -> {primary}")
        spec = registry.get(primary)
        tier = spec.reasoning_class if spec else TIER_FOR_TASK[task]
    else:
        tier = TIER_FOR_TASK[task]
        upfront = sorted(set(signals) & UPFRONT_ESCALATION)
        if upfront and tier != "large":
            tier = TIERS[TIERS.index(tier) + 1]
            reasons.append("escalated upfront: " + ", ".join(upfront))
        primary = await _tier_model(tier, ctx, needs_vision, needs_tools) or DEFAULT_TIER_MODEL[tier]
    chain: list[str] = []
    if allow_escalation:
        for higher in TIERS[TIERS.index(tier) + 1:]:
            m = await _tier_model(higher, ctx, needs_vision, needs_tools)
            if m and m != primary:
                chain.append(m)
    fb = {m: _fallbacks(m, needs_vision, needs_tools) for m in [primary, *chain]}
    return RoutePlan(task=task, tier=tier, primary=primary, escalation_chain=chain, fallbacks=fb, reasons=reasons)
