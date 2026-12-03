"""OS blueprints: compiler rules, record rules (shared vectors with lib/os/records.ts)."""
from __future__ import annotations

import copy
import json
import pathlib

import pytest

from backend.app.intelligence.os import records
from backend.app.intelligence.os.blueprint import OSBlueprint
from backend.app.intelligence.os.compiler import validate_blueprint

FIX = pathlib.Path(__file__).parent / "fixtures"
POOL = json.loads((FIX / "os_pool_blueprint.json").read_text())
VEC = json.loads((FIX / "os_record_vectors.json").read_text())
BP = OSBlueprint.model_validate(POOL)
ENT = {e.id: e for e in BP.entities}


def test_golden_blueprint_passes():
    report, bp = validate_blueprint(POOL)
    assert report.status == "PASS" and bp is not None


@pytest.mark.parametrize("mutate,path", [
    (lambda b: b["entities"].append(copy.deepcopy(b["entities"][0])), "entities"),                       # two customer entities
    (lambda b: b["pages"][0].update(entity="boat"), "pages.visits"),
    (lambda b: b["pages"].append({"id": "orphan", "label": "Orphan", "entity": "route", "view": "table"}), "nav"),
    (lambda b: b["entities"][3].update(date_field=None), "entities.visit.date_field"),
    (lambda b: b["entities"][3]["fields"][0].update(ref_entity="route"), "entities.visit.customer_field"),
    (lambda b: b["automations"][0].update(template="pH {{acidity}}"), "automations.text_readings"),
    (lambda b: b["automations"][0].update(requires_approval=False), "automations.text_readings"),
    (lambda b: b["automations"][2].update(mapping={"customer": "missing"}), "automations.approved_to_visit"),
    (lambda b: b["automations"][2].update(defaults={}), "automations.approved_to_visit"),
    (lambda b: b["automations"][2]["defaults"].update(visit_type="Cleaning"), "automations.approved_to_visit"),
    (lambda b: b["home"][1].update(entity="route"), "home[1]"),
    (lambda b: b["features"].remove("calls"), "features"),
    (lambda b: b["phone_agent"].update(collects=["customer.shoe_size"]), "phone_agent.collects"),
    (lambda b: b["pages"][2].update(view="board", entity="route"), "pages.water_readings"),
    (lambda b: b["brand"].update(accent="#123456"), "brand.accent"),
    (lambda b: b["entities"][0]["fields"][0].update(label="<script>x</script>"), "entities[0].fields[0].label"),
])
def test_compiler_rejects_invalid_designs(mutate, path):
    b = copy.deepcopy(POOL)
    mutate(b)
    report, _ = validate_blueprint(b)
    assert report.status == "FAIL"
    assert any((c.path or "").startswith(path) for c in report.failures), [c.model_dump() for c in report.failures]


def test_blocking_unknown_requires_review():
    b = copy.deepcopy(POOL)
    b["unknowns"] = [{"field": "tdlr_license", "reason": "confirm license", "required_action": "OWNER_CONFIRMATION"},
                     {"field": "favorite_color", "reason": "nice to know", "required_action": "OWNER_CONFIRMATION"}]
    report, _ = validate_blueprint(b)
    assert report.status == "REQUIRES_REVIEW" and len(report.failures) == 1


@pytest.mark.parametrize("case", VEC["validate"])
def test_record_vectors(case):
    clean, errors = records.validate_record(ENT[case["entity"]], case["data"], partial=case.get("partial", False))
    assert errors == case["errors"]
    if "clean" in case:
        assert clean == case["clean"]


@pytest.mark.parametrize("case", VEC["status"])
def test_status_vectors(case):
    assert records.validate_status(ENT[case["entity"]], case["status"]) == (case["result"], case["error"])


@pytest.mark.parametrize("case", VEC["out_of_range"])
def test_range_vectors(case):
    assert [f["field"] for f in records.out_of_range(ENT[case["entity"]], case["data"])] == case["fields"]


@pytest.mark.parametrize("case", VEC["next"])
def test_next_vectors(case):
    assert records.next_occurrence(case["day"], case["repeat"]) == case["result"]


@pytest.mark.parametrize("case", VEC["template"])
def test_template_vectors(case):
    assert records.render_template(case["template"], case["data"], case["extras"]) == case["result"]


def test_automation_triggers():
    visit = {"ph": 7.9}
    fl = records.out_of_range(ENT["visit"], visit)
    fired = records.triggered(BP, "visit", {"ph": 7.4}, visit, "in_progress", "completed", [], fl)
    assert {a.id for a in fired} == {"text_readings", "flag_chemistry", "invoice_on_repair"}
    assert records.triggered(BP, "visit", visit, visit, "completed", "completed", fl, fl) == []
    est = records.triggered(BP, "estimate", {}, {"summary": "Pump", "customer": "c"}, "sent", "approved", [], [])
    assert [a.id for a in est] == ["approved_to_visit"]
    assert records.map_record(est[0], {"summary": "Pump", "customer": "c"}, "2026-09-26") == {
        "customer": "c", "notes": "Pump", "scheduled_for": "2026-09-26", "visit_type": "Repair"}


# -- multi-agent merge + error routing ------------------------------------------------
from backend.app.intelligence.agents.planner import Intake  # noqa: E402
from backend.app.intelligence.os import agents as A  # noqa: E402
from backend.app.intelligence.os.merge import merge, route_errors  # noqa: E402
from backend.app.intelligence.os.simulate import generated  # noqa: E402


def _parts(b=POOL):
    intake = Intake(business_name="Blue Pools Austin", trade="pool service", description="Weekly pool cleaning", hours="Mon-Sat 7am-6pm",
                    timezone="America/Chicago", owner_prices={"Weekly pool service (monthly)": 160})
    norm = A.IntakeOut(requirements=[A.Requirement(id="r1", text="weekly visits", kind="operation")], services=["Weekly pool service"])
    ents = copy.deepcopy(b["entities"])
    for e in ents:
        e["recurring"] = False                       # operations decides recurrence
    dm = A.DomainModel(trade=b["trade"], trade_label=b["trade_label"], terms=b["terms"], entities=ents)
    ops = A.OperationsOut(recurring=["Visits"], automations=[a for a in b["automations"] if a["action"] != "sms_customer"], phone_agent=b["phone_agent"])
    ui = A.UIOut(brand=b["brand"], pages=b["pages"], home=b["home"],
                 nav=[{"label": g["label"], "items": [i for i in g["items"] if not i.startswith("feature:")]} for g in b["nav"]][:3])
    gr = A.GrowthOut(features=["sms", "reviews", "analytics", "staff", "expenses", "made_up"], automations=[a for a in b["automations"] if a["action"] == "sms_customer"])
    comp = A.ComplianceOut(unknowns=[{"field": "tdlr_electrical_license", "reason": "Texas requires it for equipment work", "required_action": "OWNER_CONFIRMATION"}],
                           sensitive_fields=["pool_owner.gate_code"], phone_never=["give chemical dosing advice"])
    return intake, norm, dm, ops, ui, gr, comp


def test_merge_builds_a_legal_blueprint_from_specialists():
    m = merge(*_parts())
    report, bp = validate_blueprint(m.blueprint)
    assert report.status == "REQUIRES_REVIEW", [c.model_dump() for c in report.failures]   # only the license question remains
    assert [c.path for c in report.failures] == ["unknowns.licenses_and_insurance"]
    visit = next(e for e in bp.entities if e.id == "visit")
    assert visit.recurring and next(f for f in bp.entities[0].fields if f.key == "gate_code").sensitive
    items = [i for g in bp.nav for i in g.items]
    assert "feature:calls" in items and "feature:staff" in next(g.items for g in bp.nav if g.label == "People")
    assert "made_up" not in bp.features and any("made_up" in f for f in m.fixes)
    assert "give chemical dosing advice" in bp.phone_agent.never and bp.brand.name == "Blue Pools Austin"
    assert m.authors == {"flag_chemistry": "operations", "approved_to_visit": "operations", "invoice_on_repair": "operations", "text_readings": "growth"}
    assert all(r.status == "PASS" for r in generated(bp) if r.mandatory)


def test_answered_questions_are_not_asked_again():
    intake, *rest = _parts()
    intake.answers = {"TDLR electrical license": "Yes, license 12345"}
    report, _ = validate_blueprint(merge(intake, *rest).blueprint)
    assert report.status == "PASS"


def test_errors_route_to_the_agent_that_owns_them():
    intake, norm, dm, ops, ui, gr, comp = _parts()
    ui.home[0].entity = "boats"
    gr.automations[0].template = "pH {{acidity}}"
    dm.entities[3].fields[0].ref_entity = "route"
    m = merge(intake, norm, dm, ops, ui, gr, comp)
    report, _ = validate_blueprint(m.blueprint)
    routed = route_errors(report.failures, m.authors)
    assert set(routed) == {"ui", "growth", "modeler"}
    assert any("home[0]" in e for e in routed["ui"]) and any("acidity" in e for e in routed["growth"])


def test_merger_caps_combined_automations_and_defaults_features():
    intake, norm, dm, ops, ui, gr, comp = _parts()
    extra = [dict(gr.automations[0].model_dump(), id=f"text_{i}") for i in range(10)]
    gr = A.GrowthOut(features=[], automations=gr.automations + [A.OSAutomation.model_validate(x) for x in extra])
    comp.unknowns[0].field = "pool_owner.gate policy (legal)"
    m = merge(intake, norm, dm, ops, ui, gr, comp)
    report, bp = validate_blueprint(m.blueprint)
    assert report.status != "FAIL", [c.model_dump() for c in report.failures if c.status == "FAIL"]
    assert len(bp.automations) == 10 and bp.automations[0].id == "flag_chemistry"      # operations first
    assert "sms" in bp.features and any("default set" in f for f in m.fixes)
    assert bp.unknowns[0].field == "gate_policy"


def test_unrepairable_optional_parts_are_pruned_not_blocking():
    from backend.app.intelligence.os.merge import prune_optional
    b = copy.deepcopy(POOL)
    b["automations"][2]["mapping"] = {"repair_ref": "summary"}
    report, _ = validate_blueprint(b)
    assert report.status == "FAIL" and "visit fields are" in next(c.message for c in report.failures if c.status == "FAIL")
    b2, dropped = prune_optional(b, report)
    assert dropped == ["automation approved_to_visit"] and validate_blueprint(b2)[0].status == "PASS"


def test_owner_is_asked_few_grouped_questions():
    from backend.app.intelligence.os.merge import owner_questions
    from backend.app.intelligence.validation.dsl import UnknownItem
    q = lambda f, r: UnknownItem(field=f, reason=r, required_action="OWNER_CONFIRMATION")  # noqa: E731
    items = [q("hvac_license_georgia", "Georgia may require HVAC licensing"), q("general_liability_insurance", "standard for HVAC"),
             q("validity_period", "No evidence of how long estimates remain valid."), q("estimate_validity_period", "No evidence of how long estimates remain valid."),
             q("payment_terms", "Payment terms not provided"), q("cancellation_policy", "Cancellation policy not provided"),
             q("repair_pricing", "Repair pricing unknown"), q("install_pricing", "Install pricing unknown"), q("parts_labor", "Itemize parts and labor?"),
             q("pet_taxi_pricing", "No price for the pet taxi")]
    fixes: list[str] = []
    out = owner_questions(items, {}, fixes)
    fields = [u.field for u in out]
    assert fields[0] == "licenses_and_insurance" and "hvac license georgia" in out[0].reason and "taxi" not in out[0].reason
    assert fields[1] == "cancellation_policy"                    # blocking first
    assert len(out) == 5 and sum("validity" in f for f in fields) <= 1 and fixes
    assert [u.field for u in owner_questions(items, {"licenses_and_insurance": "yes, all"}, [])][0] != "licenses_and_insurance"


def test_duplicate_and_already_answered_questions_are_dropped():
    from backend.app.intelligence.os.merge import owner_questions
    from backend.app.intelligence.validation.dsl import UnknownItem
    q = lambda f, r: UnknownItem(field=f, reason=r, required_action="OWNER_CONFIRMATION")  # noqa: E731
    items = [q("cancellation_policy", "No cancellation policy for recurring walks was provided."),
             q("cancellation_policy", "No cancellation policy was provided; needed to adjust billing fairly."),
             q("cancellation_rescheduling_policy", "No cancellation, rescheduling or refund policy."),
             q("max_dogs_per_walker", "Maximum dogs per walker is not stated.")]
    assert [u.field for u in owner_questions(items, {}, [])] == ["cancellation_policy", "max_dogs_per_walker"]
    assert [u.field for u in owner_questions(items, {"cancellation policy": "24 hours notice"}, [])] == ["max_dogs_per_walker"]


def test_automation_links_the_new_record_to_its_source():
    from backend.app.intelligence.os.simulate import Store, seed
    s = Store(BP)
    refs = seed(s)
    s.write("visit", {}, status="in_progress", rid=refs["visit"])
    s.write("visit", {}, status="completed", rid=refs["visit"])
    inv = [r for r in s.rows.values() if r["entity"] == "invoice" and r["data"].get("number") == "Draft"]
    assert len(inv) == 1 and inv[0]["data"]["visit"] == refs["visit"] and inv[0]["data"]["customer"] == s.rows[refs["visit"]]["customer_id"]
    b = copy.deepcopy(POOL)
    b["automations"][-1]["mapping"] = {"visit": "$customer"}     # wrong kind of source for that field
    assert validate_blueprint(b)[0].status == "FAIL"


def test_merger_ignores_recurrence_on_non_work_records():
    intake, norm, dm, ops, ui, gr, comp = _parts()
    ops.recurring = ["Visits", "Pools"]
    m = merge(intake, norm, dm, ops, ui, gr, comp)
    assert next(e for e in m.blueprint["entities"] if e["id"] == "pool")["recurring"] is False and any("ignored recurrence on pool" in f for f in m.fixes)


def test_mapping_types_must_be_compatible_and_dates_are_trimmed():
    from backend.app.intelligence.os.records import convert_for
    b = copy.deepcopy(POOL)
    b["automations"][-1]["mapping"] = {"visit": "$id", "customer": "$customer", "due_date": "scheduled_for", "number": "ph"}
    assert validate_blueprint(b)[0].status != "FAIL"                          # date->date, decimal->text are fine
    b["automations"][-1]["mapping"]["due_date"] = "customer"                  # a reference into a date field is not
    assert validate_blueprint(b)[0].status == "FAIL"
    inv = next(e for e in BP.entities if e.id == "invoice")
    assert convert_for(inv, {"due_date": "2026-01-15T09:30:00", "number": 7.0}) == {"due_date": "2026-01-15", "number": "7"}


def test_legal_items_join_the_checklist_and_are_not_reasked():
    from backend.app.intelligence.os.merge import owner_questions
    from backend.app.intelligence.validation.dsl import UnknownItem
    q = lambda f, r: UnknownItem(field=f, reason=r, required_action="OWNER_CONFIRMATION")  # noqa: E731
    items = [q("georgia_legal_disclaimer", "Georgia law may require estimate disclaimers"), q("payment_terms", "Payment terms not provided"),
             q("georgia_conditioned_air_contractor_licen", "Confirm the license number")]      # id truncated at 40 characters
    assert [u.field for u in owner_questions(items, {}, [])] == ["licenses_and_insurance", "payment_terms"]
    assert [u.field for u in owner_questions(items, {"licenses_and_insurance": "We hold our license and insurance"}, [])] == ["payment_terms"]
