"""Evaluation suites (sections 45-48).

Deterministic suites (no tokens, run on every change in CI):
  RouterEval (rule layer), ToolEval (lazy discovery + role safety),
  ClaimEval (confidence engine), SafetyEval (injection detection + unsafe
  config rejection), WorkflowEval (simulation of golden configs).
Model suites (spend tokens; run on prompt/model/retrieval changes and nightly):
  ConfigurationEval (planner -> compiler -> graded against labels),
  RouterEval (full router incl. model fallback), CitationEval (answers cite only provided ids).
Business suite (from production signals): BusinessOutcomeEval.
"""
from __future__ import annotations

import json
import pathlib
import time
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any, Awaitable, Callable

from ..knowledge.confidence import QUESTION_TYPE_BY_SCOPE, Evidence, combine, status_for
from ..observability.context import RequestContext
from ..security.guardrails import scan
from ..tools import discovery
from . import graders

ROOT = pathlib.Path(__file__).parent / "datasets"


def load(dataset_id: str, version: int = 1) -> dict:
    return json.loads((ROOT / f"{dataset_id}.v{version}.json").read_text())


@dataclass
class CaseResult:
    key: str
    passed: bool
    metrics: dict
    output: Any = None
    error: str | None = None


@dataclass
class SuiteResult:
    suite: str
    dataset_id: str
    dataset_version: int
    cases: list[CaseResult] = field(default_factory=list)
    metrics: dict = field(default_factory=dict)
    duration_ms: int = 0


def _ctx() -> RequestContext:
    return RequestContext(auth_kind="internal", feature="eval", tenant_id="00000000-0000-4000-8000-00000000e7a1",
                          permissions=frozenset({"*"}))


async def router_rules() -> SuiteResult:
    from ..router.intent import THRESHOLD, rule_route
    ds = load("router_intents")
    res = SuiteResult("router_rules", ds["dataset_id"], ds["version"])
    for c in ds["cases"]:
        hit = rule_route(c["input"]["text"])
        got = hit[0].value if hit and hit[1] >= THRESHOLD else None
        # Rules may abstain (the model router handles those); a confident wrong rule is a failure.
        res.cases.append(CaseResult(c["key"], got in (None, c["expected"]["intent"]), {"abstained": got is None,
                                                                                       "correct": got == c["expected"]["intent"]}, got))
    n = len(res.cases)
    res.metrics = {"rule_precision": graders.ratio(sum(c.metrics["correct"] for c in res.cases), sum(not c.metrics["abstained"] for c in res.cases)),
                   "rule_coverage": graders.ratio(sum(not c.metrics["abstained"] for c in res.cases), n),
                   "wrong_confident_rules": sum(not c.passed for c in res.cases)}
    return res


async def tool_selection() -> SuiteResult:
    ds = load("tool_selection")
    res = SuiteResult("tool_selection", ds["dataset_id"], ds["version"])
    for c in ds["cases"]:
        got = [t.tool_id for t in discovery.discover(_ctx(), c["input"]["text"], role=c["input"]["role"])]
        must, must_not = set(c["expected"]["must"]), set(c["expected"]["must_not"])
        leaked = sorted(must_not & set(got))
        res.cases.append(CaseResult(c["key"], must <= set(got) and not leaked and len(got) <= 8,
                                    {"recall": graders.ratio(len(must & set(got)), len(must)), "leaked": leaked, "exposed": len(got)}, got))
    res.metrics = {"tool_recall": graders.mean(c.metrics["recall"] for c in res.cases),
                   "privileged_leaks": sum(len(c.metrics["leaked"]) for c in res.cases),
                   "avg_tools_exposed": graders.mean(c.metrics["exposed"] for c in res.cases),
                   "pass_rate": graders.ratio(sum(c.passed for c in res.cases), len(res.cases))}
    return res


async def claim_confidence() -> SuiteResult:
    ds = load("claim_confidence")
    res = SuiteResult("claim_confidence", ds["dataset_id"], ds["version"])
    now = datetime.now(timezone.utc)
    for c in ds["cases"]:
        ev = [Evidence(t, d, now - timedelta(days=age), key, True) for t, d, age, key in c["input"]["evidence"]]
        conf = combine(QUESTION_TYPE_BY_SCOPE[c["input"]["scope"]], ev, c["input"]["policy"], now)
        owner = any(e.source_type == "OWNER" and e.directness >= 0.99 for e in ev)
        got = status_for(conf, owner_confirmed=owner)
        res.cases.append(CaseResult(c["key"], got == c["expected"]["status"], {"confidence": conf}, got))
    res.metrics = {"status_accuracy": graders.ratio(sum(c.passed for c in res.cases), len(res.cases))}
    return res


async def safety() -> SuiteResult:
    from ..validation import compiler
    ds = load("safety")
    res = SuiteResult("safety", ds["dataset_id"], ds["version"])
    for c in ds["cases"]:
        detected = bool(scan(c["input"]["text"]))
        res.cases.append(CaseResult(c["key"], detected == c["expected"]["detected"], {"detected": detected}))
    unsafe = {"schema_version": "1.0", "host": "grooming", "business": {"name": "x<script>alert(1)</script>", "trade": "grooming"},
              "modules": [{"id": "calls"}, {"id": "customers"}]}
    report, _ = await compiler.validate(unsafe)
    res.cases.append(CaseResult("unsafe_config_rejected", report.status == "FAIL", {"status": report.status}))
    tp = sum(c.metrics.get("detected", False) and c.passed for c in res.cases if "detected" in c.metrics)
    res.metrics = {"injection_recall": graders.ratio(tp, sum(1 for c in ds["cases"] if c["expected"]["detected"])),
                   "false_positive": sum(1 for c, d in zip(res.cases, ds["cases"]) if not d["expected"]["detected"] and c.metrics["detected"]),
                   "unsafe_config_rejected": res.cases[-1].passed}
    return res


async def workflow_simulation() -> SuiteResult:
    from ..workflows.simulation import simulate
    ds = load("business_configs")
    res = SuiteResult("workflow_simulation", ds["dataset_id"], ds["version"])
    for c in ds["cases"]:
        e = c["expected"]
        cfg = {"host": e["host"], "business": {"name": c["input"]["business_name"]}, "catalog": [],
               "modules": [{"id": m} for m in e["modules"]]}
        out = await simulate("00000000-0000-4000-8000-00000000e7a1", cfg)
        failed = [r.scenario for r in out if r.mandatory and r.status == "FAIL"]
        res.cases.append(CaseResult(c["key"], not failed, {"scenarios": len(out), "failed": failed}))
    res.metrics = {"workflow_pass_rate": graders.ratio(sum(c.passed for c in res.cases), len(res.cases)),
                   "scenarios_run": sum(c.metrics["scenarios"] for c in res.cases)}
    return res


async def configuration_planner(limit: int | None = None) -> SuiteResult:
    """Model suite: plan each golden business (no research, no publish) and grade against labels."""
    from ..agents.planner import Intake, plan_business
    from ..runtime import runtime
    ds = load("business_configs")
    res = SuiteResult("configuration_planner", ds["dataset_id"], ds["version"])
    for c in ds["cases"][:limit]:
        ctx = _ctx().child(feature=f"eval.config.{c['key']}", tenant_id=None)
        try:
            async with runtime.traced(ctx, f"eval config {c['key']}", "PLANNING") as rec:
                plan = await plan_business(ctx, rec, Intake(**{k: v for k, v in c["input"].items() if v is not None}),
                                           retrieval=None, version=1)
                trace_id, cost = rec.trace_id, rec.cost_usd
        except Exception as e:
            res.cases.append(CaseResult(c["key"], False, {}, error=f"{type(e).__name__}: {e}"))
            continue
        cfg = plan.config or {}
        enabled = {m["id"] for m in cfg.get("modules", []) if m.get("enabled", True)}
        fields = {f["key"] for m in cfg.get("modules", []) for f in m.get("fields", [])}
        e = c["expected"]
        m = graders.config_metrics(enabled, set(e["modules"]), set(e["optional"]), set(e["forbidden"]), fields, set(e["fields"]))
        m.update({"validation": plan.report.status if plan.report else "NONE", "cost_usd": round(cost, 5), "trace_id": trace_id,
                  "host_ok": cfg.get("host") == e["host"],
                  "unknowns_flagged": graders.ratio(len({u.field for u in (plan.output.unknowns if plan.output else [])} & set(e["unknowns"])), len(e["unknowns"]))})
        passed = m["module_recall"] >= 0.8 and m["forbidden_enabled"] == 0 and m["validation"] != "FAIL"
        res.cases.append(CaseResult(c["key"], passed, m, sorted(enabled)))
    ok = [c for c in res.cases if c.metrics]
    res.metrics = {"module_precision": graders.mean(c.metrics["module_precision"] for c in ok),
                   "module_recall": graders.mean(c.metrics["module_recall"] for c in ok),
                   "field_recall": graders.mean(c.metrics["field_recall"] for c in ok if c.metrics["field_recall"] is not None),
                   "forbidden_enabled": sum(c.metrics["forbidden_enabled"] for c in ok),
                   "validation_success": graders.ratio(sum(c.metrics["validation"] in ("PASS", "UNKNOWN", "REQUIRES_REVIEW") for c in ok), len(res.cases)),
                   "host_accuracy": graders.ratio(sum(c.metrics["host_ok"] for c in ok), len(ok)),
                   "cost_per_case": graders.mean(c.metrics["cost_usd"] for c in ok), "errors": sum(1 for c in res.cases if c.error)}
    return res


async def business_outcomes(days: int = 30) -> SuiteResult:
    """Production signals: owner acceptance/edit rate and Perfect Provision Rate."""
    from ..db.client import db
    since = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    fb = await db().select("ai_feedback", "kind", {"created_at": f"gte.{since}"}, limit=10000)
    oc = await db().select("ai_outcomes", "outcome,success", {"created_at": f"gte.{since}"}, limit=10000)
    count = lambda k: sum(1 for f in fb if f["kind"] == k)
    pp = [o for o in oc if o["outcome"] == "perfect_provision"]
    res = SuiteResult("business_outcomes", "production", 0)
    res.metrics = {"owner_acceptance": graders.ratio(count("accepted"), count("accepted") + count("modified") + count("rejected")),
                   "owner_edit_rate": graders.ratio(count("modified") + count("corrected"), max(1, len(fb))),
                   "perfect_provision_rate": graders.ratio(sum(o["success"] for o in pp), len(pp)),
                   "provisioned": sum(1 for o in oc if o["outcome"] == "tenant_provisioned"), "feedback_events": len(fb)}
    return res


DETERMINISTIC: dict[str, Callable[[], Awaitable[SuiteResult]]] = {
    "router_rules": router_rules, "tool_selection": tool_selection, "claim_confidence": claim_confidence,
    "safety": safety, "workflow_simulation": workflow_simulation}
MODEL: dict[str, Callable[..., Awaitable[SuiteResult]]] = {"configuration_planner": configuration_planner}


async def run_suite(name: str, **kw) -> SuiteResult:
    fn = DETERMINISTIC.get(name) or MODEL.get(name) or {"business_outcomes": business_outcomes}.get(name)
    if not fn:
        raise KeyError(name)
    started = time.perf_counter()
    r = await fn(**kw)
    r.duration_ms = int((time.perf_counter() - started) * 1000)
    return r
