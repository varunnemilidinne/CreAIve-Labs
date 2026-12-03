"""Release gate. A change cannot ship because it "looks better"; it ships when
REPLAY EVAL + OUTCOME EVAL + CALIBRATION CHECK + SECURITY CHECK + LATENCY BUDGET +
COST BUDGET + REGRESSION GATE all pass. Runs in the "Release gate" workflow;
scripts/release.sh deploys only a commit whose gate passed.

python -m backend.app.intelligence.reliability.gate --sha <git sha> --record
"""
from __future__ import annotations

import argparse
import asyncio
import json
import os
import pathlib
import subprocess
import sys

from . import calibration, replay
from .decisions import POLICIES, gate as selective_gate

BUDGETS = json.loads((replay.ROOT / "budgets.json").read_text())
BACKEND = pathlib.Path(__file__).resolve().parents[3]


def check(name: str, ok: bool, detail) -> dict:
    return {"check": name, "ok": bool(ok), "detail": detail}


def security() -> list[dict]:
    """Security suite: guardrails, tenant isolation, permissions, injection (pytest) + deterministic safety eval."""
    r = subprocess.run([sys.executable, "-m", "pytest", "-q", "-k", "guardrail or tenant or permission or injection or cross or redact or sensitive or staff",
                        str(BACKEND / "tests")], capture_output=True, text=True, cwd=BACKEND.parent)
    return [check("security_tests", r.returncode == 0, r.stdout.strip().splitlines()[-1] if r.stdout else r.stderr[-300:])]


def unit_and_deterministic() -> list[dict]:
    t = subprocess.run([sys.executable, "-m", "pytest", "-q", str(BACKEND / "tests")], capture_output=True, text=True, cwd=BACKEND.parent)
    e = subprocess.run([sys.executable, "-m", "backend.app.intelligence.evaluation.runner", "--suites", "deterministic", "--gate"],
                       capture_output=True, text=True, cwd=BACKEND.parent)
    return [check("unit_tests", t.returncode == 0, t.stdout.strip().splitlines()[-1] if t.stdout else t.stderr[-300:]),
            check("deterministic_evals", e.returncode == 0, e.stdout.strip().splitlines()[-1][:300] if e.stdout else e.stderr[-300:])]


async def last_passing() -> dict:
    from ..db.client import db
    rows = await db().select("ai_replay_runs", "metrics", {"passed": "is.true"}, order="created_at.desc", limit=1)
    return rows[0]["metrics"] if rows else {}


def replay_checks(report: dict, baseline: dict) -> list[dict]:
    out = []
    for ds, v in report.items():
        m, b = v["metrics"], BUDGETS.get(v["task_type"], {})
        out.append(check(f"{ds}: outcome accuracy (replay + outcome eval)", (m["outcome_accuracy"] or 0) >= b.get("outcome_accuracy_min", 1),
                         {"value": m["outcome_accuracy"], "min": b.get("outcome_accuracy_min")}))
        if "wrong_decision_max_rate" in b:
            rate = m["wrong_decision"] / max(1, m["cases"])
            out.append(check(f"{ds}: wrong decisions", rate <= b["wrong_decision_max_rate"], {"rate": round(rate, 4), "max": b["wrong_decision_max_rate"]}))
        if v["task_type"] in POLICIES:
            for c in selective_gate(v["task_type"], m):
                if c["value"] is not None:
                    out.append(check(f"{ds}: {c['metric']} (selective answering)", c["ok"], c))
        out.append(check(f"{ds}: cost budget", m["cost_per_case"] <= b.get("cost_per_case_max", 1e9), {"value": m["cost_per_case"], "max": b.get("cost_per_case_max")}))
        out.append(check(f"{ds}: latency budget", m["latency_p95_ms"] <= b.get("latency_p95_ms_max", 1e9), {"p95": m["latency_p95_ms"], "max": b.get("latency_p95_ms_max")}))
        prev = baseline.get(ds)
        if prev and prev.get("outcome_accuracy") is not None:
            tol = b.get("tolerance", 0.05)
            out.append(check(f"{ds}: regression vs last passing run", (m["outcome_accuracy"] or 0) >= prev["outcome_accuracy"] - tol,
                             {"value": m["outcome_accuracy"], "baseline": prev["outcome_accuracy"], "tolerance": tol}))
    return out


async def calibration_checks() -> list[dict]:
    out = []
    for task in POLICIES:
        m = await calibration.task_metrics(task)
        if m["n"] < calibration.MIN_CALIBRATION_N:
            out.append(check(f"calibration {task}", True, {"n": m["n"], "note": "not enough resolved predictions; the product shows evidence bands, never numbers"}))
        else:
            out.append(check(f"calibration {task}", m["ece"] is not None and m["ece"] <= calibration.MAX_ECE_FOR_DISPLAY + BUDGETS["calibration"]["max_ece_increase"],
                             {"n": m["n"], "ece": m["ece"], "brier": m["brier"]}))
    return out


async def voice_checks() -> list[dict]:
    from ..db.client import db
    from datetime import datetime, timedelta, timezone
    rows = await db().rpc("voice_latency", {"p_from": (datetime.now(timezone.utc) - timedelta(days=7)).isoformat(), "p_group": "agent"})
    if not rows:
        return [check("voice latency budget", True, {"note": "no calls with latency data in the last 7 days"})]
    b = BUDGETS["voice"]
    worst = max(rows, key=lambda r: float(r["p95"] or 0))
    return [check("voice latency budget (e2e p50 / p95, 7 days)", float(worst["p50"] or 0) <= b["e2e_p50_ms_max"] and float(worst["p95"] or 0) <= b["e2e_p95_ms_max"],
                  {"worst_agent": worst["grp"], "p50": worst["p50"], "p95": worst["p95"], "budget": b})]


async def run(sha: str | None, change_kind: str | None, do_record: bool, datasets: str | None) -> tuple[bool, dict]:
    checks = unit_and_deterministic() + security()
    report = await replay.run(datasets)
    baseline = await last_passing() if do_record else {}
    checks += replay_checks(report, baseline)
    if do_record:
        checks += await calibration_checks()
        checks += await voice_checks()
    passed = all(c["ok"] for c in checks)
    gates = {"checks": checks}
    if do_record:
        gates["run_id"] = await replay.record(report, passed, gates, sha, change_kind)
    return passed, {"passed": passed, "checks": checks, "replay": {k: v["metrics"] for k, v in report.items()},
                    "failures": {k: [r for r in v["results"] if not r["passed"]] for k, v in report.items()}}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--sha", default=os.environ.get("GITHUB_SHA"))
    ap.add_argument("--change", default=None)
    ap.add_argument("--datasets", default=None)
    ap.add_argument("--record", action="store_true")
    ap.add_argument("--out", default="release-gate.json")
    a = ap.parse_args()
    passed, out = asyncio.run(run(a.sha, a.change, a.record, a.datasets))
    pathlib.Path(a.out).write_text(json.dumps(out, indent=1, default=str))
    for c in out["checks"]:
        print(("PASS " if c["ok"] else "FAIL ") + c["check"], json.dumps(c["detail"], default=str)[:220])
    print("RELEASE GATE", "PASSED" if passed else "FAILED")
    sys.exit(0 if passed else 1)


if __name__ == "__main__":
    main()
