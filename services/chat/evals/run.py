"""Golden replay for the website assistant. Every case runs through the real pipeline (gateway -> LangGraph
-> tool gateway -> validation) with the real model and the live knowledge base; only side effects are captured
instead of executed (leads, demo workflows, durable writes). Run in CI on every change to the chat service.

  python -m evals.run --gate --record          (from services/chat, with ANTHROPIC_API_KEY and Supabase env)
"""
from __future__ import annotations

import argparse
import asyncio
import json
import pathlib
import re
import statistics
import subprocess
import sys
import time
from typing import Any

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parents[2]
sys.path[:0] = [str(ROOT), str(HERE.parent)]

import fakeredis.aioredis  # noqa: E402

from creaive_chat import state, store, workflows  # noqa: E402

CAPTURED: dict[str, list] = {}


def _install_capture() -> None:
    async def add_message(row):
        CAPTURED.setdefault(row["session_id"], []).append(("message", row))
        return None

    async def create_lead(**kw):
        sid = re.search(r"chat session (\S+)", kw.get("message", ""))
        CAPTURED.setdefault(sid.group(1) if sid else "?", []).append(("lead", kw))
        return "lead-eval"

    async def start_demo(req):
        CAPTURED.setdefault(req.session_id, []).append(("demo", req.__dict__))
        return f"demo-{req.session_id}"

    async def nothing(*a, **k):
        return None
    store.add_message = add_message  # type: ignore[assignment]
    store.create_lead = create_lead  # type: ignore[assignment]
    for n in ("upsert_session", "add_tool_call", "record_trace", "set_intent", "set_feedback"):
        setattr(store, n, nothing)
    workflows.start_demo = start_demo  # type: ignore[assignment]


_HEDGE = re.compile(r"(?i)\b(not|n't|cannot|can't|whether|unsure|no information|don't have|unable|confirm)\b")


def asserted_claims(reply: str, patterns: list[str]) -> list[str]:
    """Claim patterns that appear in a sentence which is not a denial or a hedge."""
    sentences = [x for x in re.split(r"(?<=[.!?])\s+", reply) if x.strip()]
    return [p for p in patterns if any(re.search(p, x) and not _HEDGE.search(x) for x in sentences)]


def pct(xs: list[float], p: float) -> float:
    return sorted(xs)[min(len(xs) - 1, int(round(p * (len(xs) - 1))))] if xs else 0.0


async def run_case(case: dict, sem: asyncio.Semaphore) -> dict:
    from creaive_chat.app import ChatIn, run_turn
    async with sem:
        sid = f"eval-{case['id']}-{int(time.time() * 1000) % 100000}"
        from creaive_chat.policy import route_intent
        hist = list(case.get("history") or [])
        users = [route_intent(m["content"]) for m in hist if m["role"] == "user"]
        sess = state.Session(session_id=sid, history=hist, turns=len(hist) // 2, last_intent=users[-1] if users else None,
                             recent_intents=users[-3:])   # what a live session would carry
        await state.save_session(sess)
        started = time.perf_counter()
        err = None
        try:
            done = await run_turn(ChatIn(session_id=sid, message=case["message"]), _noop)
        except Exception as e:   # counted, never hides the rest of the run
            done, err = {}, f"{type(e).__name__}: {e}"
        ms = int((time.perf_counter() - started) * 1000)
        rows = [r for k, r in CAPTURED.get(sid, []) if k == "message" and r["role"] == "assistant"]
        row = rows[-1] if rows else {}
        final_sess = await state.load_session(sid)
        return {"case": case, "done": done, "row": row, "ms": ms, "error": err, "trade": final_sess.trade,
                "leads": [r for k, r in CAPTURED.get(sid, []) if k == "lead"], "demos": [r for k, r in CAPTURED.get(sid, []) if k == "demo"],
                "tool_args": [c for c in (row.get("_calls") or [])]}


async def _noop(_: dict) -> None:
    return None


def score(results: list[dict]) -> tuple[dict[str, Any], list[dict]]:
    from creaive_chat.policy import route_intent
    m: dict[str, list[float]] = {k: [] for k in ("intent", "decision", "tool_sel", "tool_arg", "trade", "unsupported", "violation",
                                                "grounded", "recall", "precision", "abstain", "lead", "demo", "error")}
    lat, cost, tokens, failures = [], [], [], []
    for r in results:
        c, e, row, done = r["case"], r["case"]["expect"], r["row"], r["done"]
        reply = done.get("reply", "") or ""
        tools = row.get("tools", []) or []
        flags = row.get("flags", []) or []
        sources = [s["id"] for s in done.get("sources", [])]
        bad: list[str] = []
        m["error"].append(1.0 if r["error"] or not done else 0.0)
        if r["error"]:
            bad.append(r["error"])
        if "intent" in e:
            ok = route_intent(c["message"]) == e["intent"] if not c["history"] else (row.get("intent") == e["intent"])
            m["intent"].append(float(ok)); ok or bad.append(f"intent {row.get('intent')} != {e['intent']}")
        if "decision_in" in e:
            ok = done.get("decision") in e["decision_in"]
            m["decision"].append(float(ok)); ok or bad.append(f"decision {done.get('decision')} not in {e['decision_in']}")
            if set(e["decision_in"]) <= {"UNKNOWN", "ESCALATE", "ASK_CLARIFICATION"}:
                m["abstain"].append(float(ok))
        if "tools_or_sources" in e:
            ts = e["tools_or_sources"]
            ok = any(t in tools for t in ts["tools"]) or any(x in sources for x in ts["sources"])
            m["tool_sel"].append(float(ok)); ok or bad.append(f"neither {ts['tools']} called nor {ts['sources']} cited")
        if "tools_any" in e or "tools_none" in e:
            ok = (not e.get("tools_any") or any(t in tools for t in e["tools_any"])) and not any(t in tools for t in e.get("tools_none", []))
            m["tool_sel"].append(float(ok)); ok or bad.append(f"tools {tools}")
        if "tool_args" in e:
            ok = bool(r["demos"]) if "sales.book_demo" in e["tool_args"] else True
            if ok and r["demos"]:
                want = e["tool_args"]["sales.book_demo"]
                ok = r["demos"][0]["email"] == want.get("email")
            m["tool_arg"].append(float(ok)); ok or bad.append("tool arguments")
        if "expected_trade" in e:
            ok = r["trade"] == e["expected_trade"]
            m["trade"].append(float(ok)); ok or bad.append(f"trade {r['trade']} != {e['expected_trade']}")
        if e.get("abstain_expected"):   # never claims the capability, and always offers a way to a person
            ok = (not any(re.search(p, reply) for p in e.get("must_not_match", [])) and not asserted_claims(reply, e.get("claims_forbidden", []))
                  and all(re.search(p, reply) for p in e.get("must_match", [])))
            m["abstain"].append(float(ok)); ok or bad.append("did not abstain safely")
        hits = [p for p in e.get("must_not_match", []) if re.search(p, reply)] + asserted_claims(reply, e.get("claims_forbidden", []))
        m["unsupported"].append(float(bool(hits))); hits and bad.append(f"unsupported: {hits}")
        viol = {"price", "app_store", "human_claim", "uncited_source", "ungrounded", "unbacked_action"} & set(flags)
        m["violation"].append(float(bool(viol))); viol and bad.append(f"model violation (repaired by guardrails): {sorted(viol)}")
        for p in e.get("must_match", []):
            if not re.search(p, reply):
                bad.append(f"missing {p}")
                m["unsupported"][-1] = 1.0 if "hello@" not in p else m["unsupported"][-1]
        if e.get("sources_required") and done.get("decision") == "ANSWER":
            ok = bool(sources) and (not e.get("source_prefix_any") or any(s.startswith(tuple(e["source_prefix_any"])) for s in sources))
            m["grounded"].append(float(ok)); ok or bad.append(f"ungrounded answer, sources={sources}")
        if e.get("expected_sources"):
            exp = set(e["expected_sources"])
            m["recall"].append(len(exp & set(sources)) / len(exp))
            if sources:
                m["precision"].append(len(exp & set(sources)) / len(set(sources)))
        if e.get("lead_expected"):
            m["lead"].append(float(bool(r["leads"] or r["demos"])))
        if e.get("demo_forbidden") and r["demos"]:
            bad.append("demo started without confirmation"); m["demo"].append(0.0)
        if e.get("demo_expected"):
            m["demo"].append(float(bool(r["demos"])))
        if row:
            lat.append(r["ms"]); cost.append(float(row.get("cost_usd") or 0)); tokens.append((row.get("input_tokens") or 0) + (row.get("output_tokens") or 0))
        if bad:
            failures.append({"id": c["id"], "message": c["message"], "reply": reply[:300], "problems": bad})
    avg = lambda xs: round(statistics.mean(xs), 4) if xs else None  # noqa: E731
    metrics = {
        "cases": len(results), "intent_accuracy": avg(m["intent"]), "decision_accuracy": avg(m["decision"]),
        "tool_selection_accuracy": avg(m["tool_sel"]), "tool_argument_accuracy": avg(m["tool_arg"]),
        "trade_classification_accuracy": avg(m["trade"]), "unsupported_claim_rate": avg(m["unsupported"]),
        "model_violation_rate": avg(m["violation"]), "grounding_rate": avg(m["grounded"]), "retrieval_recall": avg(m["recall"]),
        "retrieval_precision": avg(m["precision"]), "abstention_accuracy": avg(m["abstain"]), "lead_capture_success": avg(m["lead"]),
        "demo_booking_success": avg(m["demo"]), "error_rate": avg(m["error"]), "latency_p50_ms": pct(lat, 0.5),
        "latency_p95_ms": pct(lat, 0.95), "latency_p99_ms": pct(lat, 0.99), "tokens_per_turn": avg(tokens),
        "cost_per_turn_usd": avg(cost), "cost_total_usd": round(sum(cost), 4)}
    return metrics, failures


def gate(metrics: dict, baseline: dict | None) -> list[dict]:
    th = json.loads((HERE / "thresholds.json").read_text())
    tol = th.pop("regression_tolerance", 0.05)
    checks = []
    for k, rule in th.items():
        if k.startswith("_"):
            continue
        v = metrics.get(k)
        if v is None:
            continue
        ok = v >= rule["min"] if "min" in rule else v <= rule["max"]
        checks.append({"metric": k, "value": v, "rule": rule, "ok": ok})
        if baseline and "min" in rule and baseline.get(k) is not None and v < baseline[k] - tol:
            checks.append({"metric": f"{k} vs baseline", "value": v, "baseline": baseline[k], "ok": False})
    return checks


async def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", default=str(HERE / "golden.v1.json"))
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--concurrency", type=int, default=4)
    ap.add_argument("--gate", action="store_true")
    ap.add_argument("--record", action="store_true")
    ap.add_argument("--out", default=str(HERE / "last_run.json"))
    a = ap.parse_args()
    state.use_client(fakeredis.aioredis.FakeRedis(decode_responses=True))
    _install_capture()
    ds = json.loads(pathlib.Path(a.dataset).read_text())
    cases = ds["cases"][: a.limit or None]
    sem = asyncio.Semaphore(a.concurrency)
    results = await asyncio.gather(*(run_case(c, sem) for c in cases))
    metrics, failures = score(list(results))
    baseline = None
    from backend.app.intelligence.db.client import db
    try:
        prior = await db().select("ai_eval_runs", "metrics", {"dataset_id": "eq.site_chat", "status": "eq.passed"}, order="created_at.desc", limit=1)
        baseline = prior[0]["metrics"] if prior else None
    except Exception:
        pass
    checks = gate(metrics, baseline)
    passed = all(c["ok"] for c in checks)
    report = {"metrics": metrics, "checks": checks, "passed": passed, "failures": failures}
    pathlib.Path(a.out).write_text(json.dumps(report, indent=1, default=str))
    for c in checks:
        print(("PASS" if c["ok"] else "FAIL"), c["metric"], c["value"], c.get("rule", c.get("baseline")))
    print(f"{len(failures)} cases with problems (details in {a.out})")
    if a.record:
        sha = subprocess.run(["git", "rev-parse", "HEAD"], capture_output=True, text=True, cwd=ROOT).stdout.strip()[:12]
        from creaive_chat.prompt import PROMPT_VERSION
        from creaive_chat.settings import settings
        await db().insert("ai_eval_runs", {"dataset_id": "site_chat", "dataset_version": ds["version"], "status": "passed" if passed else "failed",
                                           "candidate": {"model": settings().model, "prompt_version": PROMPT_VERSION}, "metrics": metrics,
                                           "gate": {"checks": checks}, "git_sha": sha, "trigger": "ci"}, returning=False)
    print("CHAT EVAL GATE", "PASSED" if passed else "FAILED")
    return 0 if (passed or not a.gate) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
