"""Production replay harness. Versioned datasets per trade and task; every case is
scored on the FINAL OUTCOME (decision + database state), not on response wording.
Any change to a prompt, model, agent, retrieval, tool, workflow, trade profile or
routing policy replays the applicable datasets before release (see gate.py).

python -m backend.app.intelligence.reliability.replay --datasets phone_intake --record
"""
from __future__ import annotations

import argparse
import asyncio
import json
import pathlib
import time
from dataclasses import dataclass, field

from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..os.blueprint import OSBlueprint
from ..os.simulate import SimError, Store
from .decisions import selective_metrics

ROOT = pathlib.Path(__file__).resolve().parent.parent / "evaluation" / "replay"
FIXTURES = pathlib.Path(__file__).resolve().parents[3] / "tests" / "fixtures"


@dataclass
class CaseResult:
    case_id: str
    dataset: str
    passed: bool
    decision: str | None
    expected_decision: str | None
    failures: list[str] = field(default_factory=list)
    actual: dict = field(default_factory=dict)
    cost_usd: float = 0.0
    latency_ms: int = 0


def load(selector: str | None = None) -> list[dict]:
    """Latest version of each dataset whose name starts with the selector."""
    latest: dict[str, dict] = {}
    for p in sorted(ROOT.glob("*.v*.json")):
        d = json.loads(p.read_text())
        if selector and not d["dataset"].startswith(selector):
            continue
        if d["dataset"] not in latest or d["version"] > latest[d["dataset"]]["version"]:
            latest[d["dataset"]] = d
    return list(latest.values())


def _eq(a, b) -> bool:
    if isinstance(a, str) and isinstance(b, str):
        return " ".join(a.lower().split()) == " ".join(b.lower().split())
    return a == b


def score_phone_intake(bp: OSBlueprint, expected: dict, decision: str, plan: dict) -> tuple[list[str], dict]:
    """PASS = right decision + right customer + right request fields + the writes succeed against the real record rules."""
    failures = []
    if decision != expected["decision"]:
        failures.append(f"decision {decision}, expected {expected['decision']}")
    cust = plan.get("customer_data") or {}
    req = plan.get("request_data") or {}
    for k, v in expected.get("customer", {}).items():
        if not _eq(cust.get(k), v):
            failures.append(f"customer.{k} = {cust.get(k)!r}, expected {v!r}")
    for k, v in expected.get("request", {}).items():
        if not _eq(req.get(k), v):
            failures.append(f"request.{k} = {req.get(k)!r}, expected {v!r}")
    if expected["decision"] == "ANSWER" and decision == "ANSWER" and not req:
        failures.append("no request record was planned")
    if expected["decision"] != "ANSWER" and req:
        failures.append("created a work request for a call that should not create one")
    state = {}
    if plan:
        s = Store(bp)
        try:
            c = s.write(plan["customer_entity"], cust, actor="caller")
            state["customer"] = c["data"]
            if req and plan.get("intake_entity"):
                data = {**req, **({plan["customer_field"]: c["id"]} if plan.get("customer_field") else {})}
                state["request"] = s.write(plan["intake_entity"], data, actor="caller")["data"]
        except SimError as e:
            failures.append(f"database write rejected: {e.fields or e}")
    return failures, state


async def run_phone_intake(ds: dict, ctx: RequestContext) -> list[CaseResult]:
    from ..os.intake import extract, plan_writes
    bp = OSBlueprint.model_validate(json.loads((FIXTURES / ds["context"]["blueprint_fixture"]).read_text()))
    today = ds["context"]["today"]
    out = []
    for c in ds["cases"]:
        rec = TraceRecorder(ctx=ctx, trace_id=f"replay-{c['id']}")
        t = time.perf_counter()
        try:
            res = await extract(ctx, rec, bp, c["input"]["transcript"], today, record_prediction=False)
            plan = plan_writes(bp, res, c["input"].get("caller_phone"), today) if res.decision == "ANSWER" or res.customer else {}
            failures, state = score_phone_intake(bp, c["expected"], res.decision, plan)
            out.append(CaseResult(c["id"], ds["dataset"], not failures, res.decision, c["expected"]["decision"], failures,
                                  {"plan": plan, "state": state, "rejected": res.rejected}, rec.cost_usd, int((time.perf_counter() - t) * 1000)))
        except Exception as e:  # a crash is a failed case, never a skipped one
            out.append(CaseResult(c["id"], ds["dataset"], False, None, c["expected"]["decision"], [f"{type(e).__name__}: {e}"[:300]],
                                  cost_usd=rec.cost_usd, latency_ms=int((time.perf_counter() - t) * 1000)))
    return out


RUNNERS = {"phone_intake": run_phone_intake}


def summarize(results: list[CaseResult]) -> dict:
    n = len(results)
    lat = sorted(r.latency_ms for r in results)
    sel = selective_metrics([{"decision": r.decision or "ABSTAIN", "correct": r.passed if r.decision == "ANSWER" else None,
                              "confident": True} for r in results])
    # abstain/escalate correctness counts as outcome accuracy (the right thing was to not act)
    # Useful coverage: of the cases that deserved an action, how many did the system act on.
    should = [r for r in results if r.expected_decision == "ANSWER"]
    useful = round(sum(r.decision == "ANSWER" for r in should) / len(should), 4) if should else None
    return {"cases": n, "outcome_accuracy": round(sum(r.passed for r in results) / n, 4) if n else None,
            "coverage": useful, "raw_coverage": sel["coverage"],
            **{k: sel[k] for k in ("selective_accuracy", "abstention_rate", "escalation_rate", "false_confidence_rate")},
            "wrong_decision": sum(r.decision != r.expected_decision for r in results),
            "cost_per_case": round(sum(r.cost_usd for r in results) / n, 5) if n else 0,
            "latency_p95_ms": lat[min(len(lat) - 1, int(0.95 * len(lat)))] if lat else 0}


async def run(selector: str | None = None) -> dict:
    ctx = RequestContext(auth_kind="internal", feature="replay", is_admin=True, permissions=frozenset({"*"}))
    report = {}
    for ds in load(selector):
        runner = RUNNERS.get(ds["task_type"])
        if not runner:
            continue
        results = await runner(ds, ctx)
        report[ds["dataset"]] = {"version": ds["version"], "task_type": ds["task_type"], "trade": ds.get("trade"),
                                 "metrics": summarize(results), "results": [r.__dict__ for r in results]}
    return report


async def record(report: dict, passed: bool, gates: dict, git_sha: str | None, change_kind: str | None) -> str:
    from ..db.client import db
    row = (await db().insert("ai_replay_runs", {"git_sha": git_sha, "change_kind": change_kind, "datasets": list(report),
                                                "metrics": {k: v["metrics"] for k, v in report.items()}, "gates": gates, "passed": passed}))[0]
    rows = [{"run_id": row["id"], "case_id": None, "dataset": ds, "passed": r["passed"], "decision": r["decision"],
             "expected_decision": r["expected_decision"], "failures": r["failures"], "actual": r["actual"], "cost_usd": r["cost_usd"],
             "latency_ms": r["latency_ms"]} for ds, v in report.items() for r in v["results"]]
    if rows:
        await db().insert("ai_replay_results", rows, returning=False)
    return row["id"]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--datasets", default=None)
    ap.add_argument("--out", default=None)
    a = ap.parse_args()
    report = asyncio.run(run(a.datasets))
    for name, v in report.items():
        print(name, json.dumps(v["metrics"]))
        for r in v["results"]:
            if not r["passed"]:
                print("   FAIL", r["case_id"], "; ".join(r["failures"])[:300])
    if a.out:
        pathlib.Path(a.out).write_text(json.dumps(report, indent=1, default=str))


if __name__ == "__main__":
    main()
