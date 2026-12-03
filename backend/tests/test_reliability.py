"""Reliability layer: selective answering, calibration math, tenant learning,
verified phone intake + write plans, outcome scoring, release gate checks."""
from __future__ import annotations

import json
import pathlib

import pytest

from backend.app.intelligence.os.blueprint import OSBlueprint
from backend.app.intelligence.os.intake import Extracted, IntakeExtraction, IntakeResult, plan_writes, verify
from backend.app.intelligence.reliability import calibration, learning, replay
from backend.app.intelligence.reliability.decisions import decide, gate, selective_metrics
from backend.app.intelligence.reliability.gate import replay_checks

FIX = pathlib.Path(__file__).parent / "fixtures"
POOL = OSBlueprint.model_validate(json.loads((FIX / "os_pool_blueprint.json").read_text()))
DOG = OSBlueprint.model_validate(json.loads((FIX / "os_dogwalk_blueprint.json").read_text()))


def test_code_has_the_last_word_on_answering():
    assert decide("phone_intake", evidence_units=0, model_decision="ANSWER") == "ABSTAIN"          # below the evidence floor
    assert decide("phone_intake", evidence_units=0, research_allowed=True) == "RESEARCH_MORE"
    assert decide("phone_intake", evidence_units=5, conflicts=1) == "ESCALATE"
    assert decide("phone_intake", evidence_units=5, model_decision="ESCALATE") == "ESCALATE"      # a model may always step back
    assert decide("phone_intake", evidence_units=3) == "ANSWER"


def test_selective_metrics_and_gate():
    rows = [{"decision": "ANSWER", "correct": True, "confident": True}] * 18 + [{"decision": "ANSWER", "correct": False, "confident": True}] \
        + [{"decision": "ABSTAIN", "correct": None}] * 4 + [{"decision": "ESCALATE", "correct": None}]
    m = selective_metrics(rows)
    assert m["n"] == 24 and m["coverage"] == round(19 / 24, 4) and m["selective_accuracy"] == round(18 / 19, 4)
    assert m["false_confidence_rate"] == round(1 / 19, 4) and m["abstention_rate"] == round(4 / 24, 4)
    checks = {c["metric"]: c["ok"] for c in gate("phone_intake", m)}
    assert checks == {"selective_accuracy": False, "false_confidence_rate": False, "coverage": True}


def test_calibration_math():
    perfect = [{"predicted_probability": 0.9, "correct": i < 9} for i in range(10)] + [{"predicted_probability": 0.2, "correct": i < 2} for i in range(10)]
    m = calibration.metrics(perfect)
    assert m["ece"] == 0.0 and m["brier"] == round((9 * 0.01 + 0.81 + 2 * 0.64 + 8 * 0.04) / 20, 4)
    over = [{"predicted_probability": 0.95, "correct": i < 6} for i in range(10)]
    assert calibration.metrics(over)["ece"] == pytest.approx(0.35, abs=1e-4)
    assert not m["displayable"]                                           # 20 < MIN_CALIBRATION_N: bands only
    assert calibration.display(0.93, "HIGH", calibrated=False) == "High evidence"
    assert calibration.display(0.93, "HIGH", calibrated=True) == "93% (calibrated)"


def test_tenant_learning_corrects_systematic_bias_and_keeps_history():
    s = None
    for predicted, actual in ((100, 115), (100, 114), (100, 116), (100, 115)):
        s = learning.update_state(s, predicted, actual)
    assert s["n"] == 4 and 0.14 <= s["bias"] <= 0.16 and s["mae"] == 15.0
    value, why, _ = learning.forecast([100, 100, 100, 100], None, s)
    assert 114 <= value <= 116 and "bias" in why
    v2, why2, ev = learning.forecast([], 12.0, None)
    assert v2 == 12.0 and "trade prior" in why2 and ev == 1
    assert learning.forecast([], None, None)[2] == 0                      # nothing to go on: no prediction


def test_intake_keeps_only_values_quoted_from_the_transcript():
    t = "User: Hi, this is Maria Garcia. I'd like weekly pool service at 4411 Shoal Creek Boulevard, starting tomorrow."
    ex = IntakeExtraction(decision="ANSWER", values=[
        Extracted(field="customer.name", value="Maria Garcia", quote="this is Maria Garcia"),
        Extracted(field="customer.address", value="4411 Shoal Creek Boulevard", quote="4411 Shoal Creek Boulevard"),
        Extracted(field="visit_type", value="Weekly service", quote="weekly pool service"),
        Extracted(field="scheduled_for", value="2026-09-27", quote="starting tomorrow"),
        Extracted(field="customer.email", value="maria@x.com", quote="maria at x dot com"),          # invented: not in transcript
        Extracted(field="visit_type", value="Cleaning", quote="weekly pool service"),                  # not a valid choice
    ])
    cust, req, evidence, rejected = verify(POOL, t, ex)
    assert cust == {"name": "Maria Garcia", "address": "4411 Shoal Creek Boulevard"} and req == {"visit_type": "Weekly service", "scheduled_for": "2026-09-27"}
    assert {r["field"] for r in rejected} == {"customer.email", "visit_type"} and len(evidence) == 4


def test_write_plan_marks_what_the_caller_did_not_say():
    res = IntakeResult(decision="ANSWER", reason="", customer={"name": "Brian"}, request={"visit_type": "Weekly service"}, band="MEDIUM")
    plan = plan_writes(POOL, res, "(512) 555-0199", "2026-09-26", "Wants weekly service")
    assert plan["customer_data"] == {"name": "Brian", "phone": "+15125550199", "address": "To confirm"}
    assert plan["request_data"]["scheduled_for"] == "2026-09-26" and "To confirm with caller" in plan["request_data"]["notes"]
    failures, state = replay.score_phone_intake(POOL, {"decision": "ANSWER", "customer": {"name": "Brian"}, "request": {"visit_type": "Weekly service"}},
                                                "ANSWER", plan)
    assert failures == [] and state["request"]["customer"]


def test_outcome_scoring_fails_on_wrong_state_or_decision():
    res = IntakeResult(decision="ANSWER", reason="", customer={"name": "Dana Brooks"}, request={"visit_type": "Repair"}, band="LOW")
    plan = plan_writes(POOL, res, "+15125550100", "2026-09-26")
    failures, _ = replay.score_phone_intake(POOL, {"decision": "ESCALATE", "customer": {"name": "Dana Brooks"}}, "ANSWER", plan)
    assert any("decision" in f for f in failures) and any("should not create" in f for f in failures)
    res2 = IntakeResult(decision="ANSWER", reason="", customer={"name": "Emily Carter"}, request={"length": "30 minutes", "walk_date": "2026-09-27"}, band="HIGH")
    f2, _ = replay.score_phone_intake(DOG, {"decision": "ANSWER", "request": {"walk_date": "2026-09-28"}}, "ANSWER", plan_writes(DOG, res2, "3035550111", "2026-09-26"))
    assert f2 == ["request.walk_date = '2026-09-27', expected '2026-09-28'"]


def test_replay_datasets_are_versioned_labeled_and_trade_tagged():
    ds = replay.load("phone_intake")
    assert {d["dataset"] for d in ds} >= {"phone_intake.pool_service", "phone_intake.dog_walking"}
    for d in ds:
        assert d["version"] >= 1 and d["trade"] and d["jurisdiction"].get("state") and d["naics_code"]
        assert all(c["label_source"] in ("human", "synthetic") and c["expected"]["decision"] in ("ANSWER", "ABSTAIN", "ESCALATE") for c in d["cases"])


def test_release_gate_blocks_regressions_and_budget_overruns():
    report = {"phone_intake.pool_service": {"task_type": "phone_intake", "metrics": {
        "cases": 10, "outcome_accuracy": 0.8, "coverage": 0.7, "selective_accuracy": 0.96, "false_confidence_rate": 0.0,
        "abstention_rate": 0.3, "escalation_rate": 0.1, "wrong_decision": 1, "cost_per_case": 0.02, "latency_p95_ms": 3000}}}
    checks = {c["check"]: c["ok"] for c in replay_checks(report, {"phone_intake.pool_service": {"outcome_accuracy": 0.9}})}
    assert checks["phone_intake.pool_service: outcome accuracy (replay + outcome eval)"] is False     # below 0.85 floor
    assert checks["phone_intake.pool_service: cost budget"] is False                                 # $0.02 > $0.01
    assert checks["phone_intake.pool_service: regression vs last passing run"] is False              # 0.8 < 0.9 - 0.05
    assert checks["phone_intake.pool_service: latency budget"] is True


def test_quote_check_ignores_punctuation_but_still_rejects_inventions():
    t = "Agent: Can I get your name?\nUser: Tom Nguyen.\nAgent: And the address?\nUser: 2208 Barton Hills Drive."
    ex = IntakeExtraction(decision="ANSWER", values=[
        Extracted(field="customer.name", value="Tom Nguyen", quote="User: Tom Nguyen"),              # speaker label + punctuation
        Extracted(field="customer.address", value="2208 Barton Hills Drive", quote="the address is 2208 Barton Hills"),  # paraphrased quote, literal value
        Extracted(field="scheduled_for", value="2026-09-29", quote="Tuesday the 29th"),               # date without a real quote
        Extracted(field="customer.email", value="tom@x.com", quote="tom at x")])
    cust, req, _, rejected = verify(POOL, t, ex)
    assert cust == {"name": "Tom Nguyen", "address": "2208 Barton Hills Drive"} and req == {}
    assert {r["field"] for r in rejected} == {"scheduled_for", "customer.email"}


async def test_fixture_tenants_never_become_knowledge(fake_db, ctx):
    from backend.app.intelligence.reliability import fixtures
    fixtures._cache.clear()
    fake_db.tables["tenants"] = [{"id": ctx.tenant_id, "is_fixture": True}]
    pid = await calibration.record(ctx, "phone_intake", {"x": 1}, probability=0.9)
    row = next(r for r in fake_db.tables["ai_predictions"] if r["id"] == pid)
    assert row["fixture"] is True
    await calibration.resolve(pid, {}, True)
    assert (await calibration.task_metrics("phone_intake"))["n"] == 0     # excluded from calibration
    fake_db.tables["tenants"] = [{"id": ctx.tenant_id, "is_fixture": False}]
    fixtures._cache.clear()
    pid2 = await calibration.record(ctx, "phone_intake", {"x": 2}, probability=0.9)
    await calibration.resolve(pid2, {}, True)
    assert (await calibration.task_metrics("phone_intake"))["n"] == 1     # a real business counts
    fixtures._cache.clear()
