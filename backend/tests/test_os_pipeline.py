"""The multi-agent OS generation steps end to end with scripted agents:
intake -> domain model -> 4 specialists in parallel -> code merge/validate ->
error routed back to ONE agent -> independent review -> validate -> simulate."""
from __future__ import annotations

import copy
import json
import pathlib

from backend.app.intelligence.agents.planner import Intake
from backend.app.intelligence.observability.traces import TraceRecorder
from backend.app.intelligence.os import pipeline as P
from backend.app.intelligence.workflows.engine import RunContext

from .conftest import text_response, tool_response

POOL = json.loads((pathlib.Path(__file__).parent / "fixtures" / "os_pool_blueprint.json").read_text())
MARKERS = {"You normalize": "intake", "domain modeler": "modeler", "operations specialist": "operations", "UI/UX specialist": "ui",
           "growth specialist": "growth", "compliance and security specialist": "compliance", "independent reviewer": "reviewer",
           "realistic test scenarios": "scenarios"}


def outputs(bad_ui_once: bool):
    b = copy.deepcopy(POOL)
    calls: dict[str, int] = {}
    ents = copy.deepcopy(b["entities"])
    ui_nav = [{"label": g["label"], "items": [i for i in g["items"] if not i.startswith("feature:")]} for g in b["nav"]][:3]

    def out(agent: str) -> dict:
        n = calls[agent] = calls.get(agent, 0) + 1
        if agent == "intake":
            return {"requirements": [{"id": "r1", "text": "Weekly pool cleaning on routes", "kind": "operation"},
                                     {"id": "r2", "text": "Text pH and chlorine readings to the pool owner", "kind": "communication"}],
                    "services": ["Weekly pool service"]}
        if agent == "modeler":
            return {"trade": "pool_service", "trade_label": "Pool service", "terms": b["terms"], "entities": ents,
                    "coverage": {"r1": ["visit"], "r2": ["visit"]}}
        if agent == "operations":
            return {"recurring": ["visit"], "automations": [a for a in b["automations"] if a["action"] != "sms_customer"], "phone_agent": b["phone_agent"]}
        if agent == "ui":
            home = copy.deepcopy(b["home"])
            if bad_ui_once and n == 1:
                home[0]["entity"] = "boats"          # the UI agent makes a mistake the validator must catch
            return {"brand": b["brand"], "pages": b["pages"], "nav": ui_nav, "home": home}
        if agent == "growth":
            return {"features": ["sms", "reviews", "marketing", "retention", "analytics", "brain", "staff", "expenses"],
                    "automations": [a for a in b["automations"] if a["action"] == "sms_customer"]}
        if agent == "compliance":
            return {"sensitive_fields": ["pool_owner.gate_code"], "phone_never": ["give chemical dosing advice"], "unknowns": []}
        if agent == "reviewer":
            return {"fit_score": 0.91, "verdict": "PASS"}
        return {"scenarios": [{"name": "new customer, first visit, readings high", "steps": [
            {"op": "create", "entity": "pool_owner", "alias": "o", "data": {"name": "Maria Garcia", "phone": "5125550142", "address": "4411 Shoal Creek"}},
            {"op": "create", "entity": "visit", "alias": "v", "data": {"customer": "$o", "scheduled_for": "2026-01-16", "visit_type": "Weekly service"}},
            {"op": "update", "target": "v", "data": {"ph": 7.9, "chlorine": 2}},
            {"op": "set_status", "target": "v", "status": "completed"}],
            "expect": [{"kind": "status", "target": "v", "value": "completed"}, {"kind": "flag", "target": "v", "value": "ph"},
                       {"kind": "automation", "value": "text_readings"}]}]}
    return out, calls


def scripted(provider, out):
    def respond(model, request):
        system = " ".join(b["text"] for b in request.system) if isinstance(request.system, list) else str(request.system or "")
        agent = next((a for m, a in MARKERS.items() if m in system), None)
        if not agent:
            return text_response("anthropic", model, "ok")
        return tool_response("anthropic", model, "emit_result", out(agent), f"tu_{agent}")
    provider.script = [respond] * 60


async def run_steps(rc, *fns):
    for fn in fns:
        r = await fn(rc)
        rc.run["state"].update(r.state)
        while r.status == "waiting":       # the engine re-invokes a waiting step; do the same here
            r = await fn(rc)
            rc.run["state"].update(r.state)
        yield fn.__name__, r


async def test_multi_agent_generation_repairs_only_the_failing_agent(anthropic_fake, fake_db, ctx, monkeypatch):
    out, calls = outputs(bad_ui_once=True)
    scripted(anthropic_fake, out)

    async def no_knowledge(rc):
        return "No trade knowledge is available yet."

    async def no_template(slug):
        return None
    monkeypatch.setattr(P, "_knowledge", no_knowledge)
    monkeypatch.setattr(P, "_template", no_template)
    intake = Intake(business_name="Blue Pools Austin", trade="pool service", description="Weekly pool cleaning; we text readings.",
                    timezone="America/Chicago", owner_prices={"Weekly pool service (monthly)": 160})
    run = {"id": "run-1", "tenant_id": None, "input": {"intake": intake.model_dump()},
           "state": {"intake": intake.model_dump(), "trade": "pool_service"}}
    rc = RunContext(run=run, ctx=ctx, rec=TraceRecorder(ctx=ctx, trace_id="t"))
    results = {name: r async for name, r in run_steps(rc, P.s_choose_path, P.s_os_intake, P.s_os_model, P.s_os_specialists,
                                                         P.s_os_assemble, P.s_os_review, P.os_validate, P.os_simulate)}

    assert results["s_choose_path"].output["path"] == "os"
    assemble = results["s_os_assemble"]
    assert assemble.status == "succeeded", assemble.output
    first, last = assemble.output["rounds"][0], assemble.output["rounds"][-1]
    assert first["status"] == "FAIL" and first["errors"] == {"ui": 1} and last["status"] == "PASS"
    # the error went back to the UI agent only; nobody else was re-run
    assert calls == {"intake": 1, "modeler": 1, "operations": 1, "ui": 2, "growth": 1, "compliance": 1, "reviewer": 1, "scenarios": 1}
    assert results["s_os_review"].output["fit_score"] == 0.91
    assert results["os_validate"].status == "succeeded"
    sim = results["os_simulate"]
    assert sim.status == "succeeded" and not sim.output["failed"] and not sim.output["realistic_failed"], sim.output
    saved = fake_db.tables["os_blueprints"][-1]
    assert saved["status"] == "validated" and saved["blueprint"]["brand"]["name"] == "Blue Pools Austin"
    assert any(f["sensitive"] for e in saved["blueprint"]["entities"] for f in e["fields"])


def test_known_trades_stay_on_their_hand_built_dashboards():
    assert P.host_for("Lawn care") == "landscaping" and P.host_for("restaurant") == "restaurant"
    assert P.host_for("pool service") is None and P.host_for("dog walking") is None


async def test_reviewer_failure_repairs_the_named_agents_then_re_reviews(anthropic_fake, fake_db, ctx, monkeypatch):
    out, calls = outputs(bad_ui_once=False)
    reviews = iter([{"fit_score": 0.64, "verdict": "FAIL", "uncovered_requirements": ["r2: readings are never texted"],
                     "issues": [{"agent": "growth", "problem": "no customer text after a visit"}]},
                    {"fit_score": 0.9, "verdict": "PASS"}])

    def out2(agent):
        if agent != "reviewer":
            return out(agent)
        calls["reviewer"] = calls.get("reviewer", 0) + 1
        return next(reviews)
    scripted(anthropic_fake, out2)

    async def no_knowledge(rc):
        return ""

    async def no_template(slug):
        return None
    monkeypatch.setattr(P, "_knowledge", no_knowledge)
    monkeypatch.setattr(P, "_template", no_template)
    intake = Intake(business_name="Blue Pools Austin", trade="pool service", description="Weekly pool cleaning; we text readings.")
    run = {"id": "run-2", "tenant_id": None, "input": {"intake": intake.model_dump()}, "state": {"intake": intake.model_dump(), "trade": "pool_service"}}
    rc = RunContext(run=run, ctx=ctx, rec=TraceRecorder(ctx=ctx, trace_id="t"))
    results = {n: r async for n, r in run_steps(rc, P.s_choose_path, P.s_os_intake, P.s_os_model, P.s_os_specialists, P.s_os_assemble, P.s_os_review)}
    rv = results["s_os_review"]
    assert rv.status == "succeeded" and rv.output["fit_score"] == 0.9 and rv.output["rounds"] == 2
    # growth (named by the reviewer) and modeler + operations (uncovered requirement) re-ran; a model change re-runs every specialist
    assert calls["modeler"] == 2 and calls["growth"] == 2 and calls["ui"] == 2 and calls["reviewer"] == 2


def test_browser_step_needs_evidence_for_every_page_and_form():
    from backend.app.intelligence.workflows.onboarding import browser_evidence_missing
    bp = copy.deepcopy(POOL)
    rc = RunContext(run={"id": "r", "state": {"path": "os", "os_blueprint": bp, "os_blueprint_id": "b1"}}, ctx=None, rec=None)
    skipped_only = [{"scenario": "crew portal", "status": "SKIPPED"}]
    assert len(browser_evidence_missing(rc, skipped_only)) == len(P.os_pages(bp)) + len(bp["entities"])     # nothing proven
    all_pass = [{"scenario": f"page {p}?preview=b1", "status": "PASS"} for p in P.os_pages(bp)] + \
               [{"scenario": f"create {e['label'].lower()} through the form", "status": "PASS"} for e in bp["entities"]]
    assert browser_evidence_missing(rc, all_pass) == []


async def test_resuming_a_step_clears_its_old_evidence(fake_db):
    from backend.app.intelligence.workflows import engine
    fake_db.tables["wf_runs"] = [{"id": "r1", "state": {"browser_requested_at": "x", "keep": 1}}]
    fake_db.tables["wf_verifications"] = [{"run_id": "r1", "kind": "browser"}, {"run_id": "r1", "kind": "simulation"}]
    fake_db.tables["wf_steps"] = [{"run_id": "r1", "step": "browser_verify"}, {"run_id": "r1", "step": "simulate"}]
    await engine.reset_steps(fake_db.tables["wf_runs"][0], ["browser_verify"])
    assert [v["kind"] for v in fake_db.tables["wf_verifications"]] == ["simulation"] and [s["step"] for s in fake_db.tables["wf_steps"]] == ["simulate"]
    assert fake_db.tables["wf_runs"][0]["state"] == {"keep": 1}
