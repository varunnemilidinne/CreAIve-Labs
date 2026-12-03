"""Eval runner + regression gate.

  python -m backend.app.intelligence.evaluation.runner --suites deterministic --gate           (CI, no DB, no tokens)
  python -m backend.app.intelligence.evaluation.runner --suites configuration_planner --store --gate --limit 6
Results are stored in ai_eval_runs / ai_eval_results with --store; the gate
compares against the last passing stored run (or the committed baselines file
when running without a database) and exits non-zero on regression.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import pathlib
import sys
from datetime import datetime, timezone

from ..config import settings
from . import graders
from .suites import DETERMINISTIC, MODEL, SuiteResult, load, run_suite

BASELINES = pathlib.Path(__file__).parent / "baselines.json"


async def _store(res: SuiteResult, gate: dict, trigger: str) -> str | None:
    from ..db.client import db
    if res.dataset_id != "production":
        ds = load(res.dataset_id, res.dataset_version)
        await db().upsert("ai_eval_datasets", {"dataset_id": ds["dataset_id"], "version": ds["version"], "description": ds["description"],
                                               "synthetic": ds["synthetic"], "eval_class": ds["eval_class"]}, on_conflict="dataset_id,version")
        await db().upsert("ai_eval_cases", [{"dataset_id": ds["dataset_id"], "dataset_version": ds["version"], "case_key": c["key"],
                                             "input": c["input"], "expected": c["expected"], "labels": {"synthetic": ds["synthetic"]}}
                                            for c in ds["cases"]], on_conflict="dataset_id,dataset_version,case_key")
    run = (await db().insert("ai_eval_runs", {
        "dataset_id": res.dataset_id, "dataset_version": res.dataset_version,
        "candidate": {"suite": res.suite, "runtime": settings().git_sha},
        "status": "passed" if gate["passed"] else "failed", "metrics": {**res.metrics, "duration_ms": res.duration_ms}, "gate": gate,
        "git_sha": settings().git_sha, "trigger": trigger, "finished_at": datetime.now(timezone.utc).isoformat()}))[0]
    if res.dataset_id != "production":
        cases = {c["case_key"]: c["id"] for c in await db().select("ai_eval_cases", "id,case_key",
                                                                   {"dataset_id": f"eq.{res.dataset_id}", "dataset_version": f"eq.{res.dataset_version}"})}
        rows = [{"run_id": run["id"], "case_id": cases[c.key], "passed": c.passed, "metrics": c.metrics,
                 "output": c.output if isinstance(c.output, (dict, list, str, type(None))) else str(c.output), "error": c.error,
                 "trace_id": (c.metrics or {}).get("trace_id")} for c in res.cases if c.key in cases]
        if rows:
            await db().insert("ai_eval_results", rows, returning=False)
    return run["id"]


async def _baseline(suite: str, store: bool) -> dict | None:
    if store:
        from ..db.client import DBError, db
        try:
            rows = await db().select("ai_eval_runs", "metrics,candidate", {"status": "eq.passed", "candidate->>suite": f"eq.{suite}"},
                                     order="created_at.desc", limit=1)
            if rows:
                return rows[0]["metrics"]
        except DBError:
            pass
    if BASELINES.exists():
        return json.loads(BASELINES.read_text()).get(suite)
    return None


async def main_async(argv: list[str]) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--suites", default="deterministic")
    ap.add_argument("--store", action="store_true")
    ap.add_argument("--gate", action="store_true")
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--trigger", default="manual")
    ap.add_argument("--write-baselines", action="store_true")
    a = ap.parse_args(argv)
    names = list(DETERMINISTIC) if a.suites == "deterministic" else list(MODEL) if a.suites == "model" else a.suites.split(",")
    failed = False
    report = {}
    for name in names:
        res = await run_suite(name, **({"limit": a.limit} if name in MODEL and a.limit else {}))
        g = graders.gate(name, res.metrics, await _baseline(name, a.store))
        run_id = await _store(res, g, a.trigger) if a.store else None
        report[name] = {"metrics": res.metrics, "gate": g, "run_id": run_id,
                        "failed_cases": [c.key for c in res.cases if not c.passed][:20]}
        failed = failed or not g["passed"]
        print(f"{'PASS' if g['passed'] else 'FAIL'} {name}: {json.dumps(res.metrics, default=str)}", file=sys.stderr)
        for chk in g["checks"]:
            if not chk["ok"]:
                print(f"   regression: {chk}", file=sys.stderr)
    if a.write_baselines:
        current = json.loads(BASELINES.read_text()) if BASELINES.exists() else {}
        current.update({n: r["metrics"] for n, r in report.items() if r["gate"]["passed"]})
        BASELINES.write_text(json.dumps(current, indent=1, default=str))
    print(json.dumps(report, default=str))
    return 1 if (a.gate and failed) else 0


def main() -> None:
    sys.exit(asyncio.run(main_async(sys.argv[1:])))


if __name__ == "__main__":
    main()
