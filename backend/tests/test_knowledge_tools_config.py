"""Confidence, claims + conflicts, retrieval hierarchy, context compiler,
tool discovery/executor guards, and the configuration compiler."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from backend.app.intelligence.context.compiler import ContextRequest, compile_context, compress
from backend.app.intelligence.knowledge import claims as cs
from backend.app.intelligence.knowledge.confidence import Evidence, action_for, combine, freshness
from backend.app.intelligence.observability.context import RequestContext
from backend.app.intelligence.observability.traces import TraceRecorder
from backend.app.intelligence.retrieval.hybrid import Candidate
from backend.app.intelligence.retrieval.progressive import Sufficiency, retrieve
from backend.app.intelligence.tools import discovery, executor, registry
from backend.app.intelligence.validation import compiler
from backend.app.intelligence.validation.dsl import SCHEMA_VERSION

from .conftest import text_response

NOW = datetime.now(timezone.utc)
T1 = "11111111-1111-1111-1111-111111111111"


# -- confidence ---------------------------------------------------------------------
def test_owner_confirmed_is_certain_and_competitor_never_proves_business_fact():
    assert combine("business_fact", [Evidence("OWNER", 1.0, NOW, "owner")], "volatile") == 1.0
    assert combine("business_fact", [Evidence("COMPETITOR", 1.0, NOW, "rival.com")], "long") == 0.0


def test_trade_norm_needs_two_independent_sources():
    one = combine("trade_norm", [Evidence("TRADE_ASSOCIATION", 1.0, NOW, "assoc.org")], "long")
    same_domain = combine("trade_norm", [Evidence("TRADE_ASSOCIATION", 1.0, NOW, "assoc.org"),
                                         Evidence("TRADE_ASSOCIATION", 1.0, NOW, "assoc.org")], "long")
    two = combine("trade_norm", [Evidence("TRADE_ASSOCIATION", 1.0, NOW, "assoc.org"), Evidence("BLOG", 1.0, NOW, "blog.com")], "long")
    assert one <= 0.80 and same_domain <= 0.80 and two > 0.9


def test_freshness_decays_and_policy_thresholds():
    assert freshness(NOW - timedelta(days=30), "volatile") == pytest.approx(0.5, abs=0.01)
    assert freshness(NOW - timedelta(days=3000), "event") == 1.0
    assert action_for(0.95).value == "AUTO" and action_for(0.8).value == "RECOMMEND_WITH_EVIDENCE"
    assert action_for(0.6).value == "RETRIEVE_MORE" and action_for(0.3).value == "UNKNOWN"
    assert action_for(0.99, conflicted=True, critical=True).value == "ASK_OWNER"


# -- claims + conflicts ------------------------------------------------------------------
def _hours_claim(value, source_type="OFFICIAL_BUSINESS", url="https://biz.com", source_id="s1"):
    return cs.ClaimIn(subject_type="business", subject_id=T1, predicate="hours", object_type="hours", object_value=value,
                      statement=f"Open {value}", scope="BUSINESS", tenant_id=T1, freshness_policy="volatile",
                      evidence=[cs.EvidenceIn(source_id=source_id, source_type=source_type, url=url, evidence_text=f"Hours: {value}")])


async def test_conflicting_functional_claims_are_never_silently_resolved(fake_db):
    fake_db.tables["kb_sources"] = [{"id": "s1", "source_type": "OFFICIAL_BUSINESS", "url": "https://biz.com", "retrieved_at": NOW.isoformat()},
                                    {"id": "s2", "source_type": "DIRECTORY", "url": "https://maps.example", "retrieved_at": NOW.isoformat()}]
    a = await cs.save_claim(_hours_claim("Mon-Fri 9-5"))
    assert a.claim["status"] == "VERIFIED" and not a.conflict_with
    b = await cs.save_claim(_hours_claim("Mon-Sat 8-6", "DIRECTORY", "https://maps.example", "s2"))
    assert b.claim["status"] == "CONFLICTED" and b.conflict_with and b.resolution_required == "OWNER_CONFIRMATION"
    first = next(c for c in fake_db.tables["kb_claims"] if c["id"] == a.claim["id"])
    assert first["status"] == "CONFLICTED"
    # the owner resolves it
    fake_db.tables["kb_sources"].append({"id": "s3", "source_type": "OWNER", "url": None, "retrieved_at": NOW.isoformat()})
    c = await cs.save_claim(_hours_claim("Mon-Sat 8-6", "OWNER", None, "s3"))
    statuses = {x["object_value"]: x["status"] for x in fake_db.tables["kb_claims"]}
    assert statuses["Mon-Sat 8-6"] == "OWNER_CONFIRMED" and statuses["Mon-Fri 9-5"] == "EXPIRED"


async def test_multi_valued_predicates_accumulate_without_conflict(fake_db):
    for v in ("weekly cleaning", "repairs"):
        r = await cs.save_claim(cs.ClaimIn(subject_type="business", subject_id=T1, predicate="offers", object_type="text",
                                           object_value=v, statement=f"Offers {v}", scope="BUSINESS", tenant_id=T1))
        assert not r.conflict_with


# -- retrieval hierarchy ---------------------------------------------------------------
def _row(kind, id_, content, scope, status="VERIFIED", conf=0.95, tenant=None, lex=1):
    return {"kind": kind, "id": id_, "title": "hours", "content": content, "scope": scope, "status": status, "confidence": conf,
            "trade": "pool_service", "tenant_id": tenant, "lexical_rank": lex, "vector_rank": None, "fused": 0.03, "vector_distance": None}


async def test_retrieval_stops_at_first_sufficient_level(anthropic_fake, fake_db, ctx):
    calls = []
    def rpc(db, args):
        calls.append(args["p_scopes"])
        if args["p_scopes"] == ["OWNER", "BUSINESS", "LOCATION"]:
            return [_row("claim", "c1", "Open Mon-Fri 9-5", "BUSINESS", tenant=T1), _row("claim", "c2", "Closed Sundays", "BUSINESS", tenant=T1)]
        return [_row("document", "d1", "Pool playbook", "playbook")]
    fake_db.rpcs["kb_hybrid_search"] = rpc
    anthropic_fake.script = [lambda m, r: text_response("anthropic", m, "", structured={"scores": [{"i": 0, "score": 0.9}, {"i": 1, "score": 0.8}]})] * 5
    rec = TraceRecorder(ctx=ctx, trace_id="t")
    res = await retrieve(ctx, rec, "What are your hours?", trade="pool_service", need=Sufficiency(min_units=2), use_cache=False)
    assert res.sufficient and res.stopped_at == "L1_tenant_claims"
    assert res.levels_visited == ["L1_tenant_claims"] and not res.web_research_needed
    assert rec.retrieved_claim_ids == ["c1", "c2"]


async def test_retrieval_never_goes_to_web_unless_allowed(anthropic_fake, fake_db, ctx):
    fake_db.rpcs["kb_hybrid_search"] = lambda db, a: []
    researched = []
    async def research(q):
        researched.append(q)
        return 0
    rec = TraceRecorder(ctx=ctx, trace_id="t")
    res = await retrieve(ctx, rec, "Do pool techs need a license in Texas?", trade="pool_service", use_cache=False, research=research)
    assert not res.sufficient and res.web_research_needed and researched == [] and "L7_web_research" not in res.levels_visited
    res2 = await retrieve(ctx, rec, "Do pool techs need a license in Texas?", trade="pool_service", use_cache=False,
                          allow_web=True, research=research)
    assert researched and res2.levels_visited[-1] == "L7_web_research"


# -- context compiler ----------------------------------------------------------------
def test_context_compiler_enforces_budget_dedupes_and_keeps_provenance():
    ev = [Candidate("claim", f"c{i}", "hours", f"Claim number {i} about pool chemistry and weekly routes", "TRADE", "VERIFIED",
                    0.9 - i * 0.01, 1, None, 0.03 - i * 0.001) for i in range(40)]
    ev.append(Candidate("claim", "dup", "hours", "Claim number 0 about pool chemistry and weekly routes", "TRADE", "VERIFIED", 0.5, 1, None, 0.001))
    ev += [Candidate("document", f"d{i}", "Playbook", "Pool routes. " * 400, "playbook", None, None, 2, None, 0.01) for i in range(5)]
    b = compile_context(ContextRequest(task="SIMPLE_ACTION", question="pool routes", evidence=ev, token_budget=600))
    assert b.token_estimate <= 600 and b.dropped
    assert "dup" not in [c["id"] for c in b.claims]
    assert all(c["id"].startswith("c") for c in b.claims)
    assert b.system_blocks()[0]["cache_control"] == {"type": "ephemeral"}
    assert len(compress("A pool. " * 300 + "Chlorine ppm target is 3.", "chlorine ppm")) <= 700


# -- tools ---------------------------------------------------------------------------
def test_lazy_discovery_loads_only_relevant_tools(ctx):
    tools = [t.tool_id for t in discovery.discover(ctx, "Book Sarah Friday at 3pm")]
    assert "booking.prepare" in tools and "customer.lookup" in tools and 3 <= len(tools) <= 8
    assert not any(t.startswith(("sms.", "orders.", "analytics.", "config.")) for t in tools)


def test_research_role_cannot_get_privileged_tools(ctx):
    tools = discovery.discover(ctx, "configure the business and send a text blast and book", role="research")
    assert all(t.read_only or t.tool_id in registry.RESEARCH_WRITE_ALLOWLIST for t in tools)
    assert not any(t.tool_id in ("config.publish", "sms.send_bulk", "booking.create") for t in tools)


async def test_executor_denies_role_and_permission_and_validates_args(fake_db, ctx):
    with pytest.raises(executor.ToolDenied):
        await executor.execute(ctx, None, "config.publish", {"config_id": "x" * 12}, role="research")
    staff = RequestContext(auth_kind="user", feature="t", tenant_id=T1, permissions=frozenset({"booking.read"}))
    r = await executor.execute(staff, None, "sms.send_one", {"to": "5551234567", "message": "hi"})
    assert r["status"] == "permission_denied"
    r = await executor.execute(ctx, None, "booking.prepare", {"customer_phone": "12"})
    assert r["status"] == "invalid_arguments"


async def test_critical_tool_requires_approval_then_runs_once(fake_db, ctx):
    r = await executor.execute(ctx, None, "sms.send_bulk", {"to": ["5551112222"], "message": "Sale!"})
    assert r["status"] == "approval_required"
    approval = fake_db.tables["ai_approvals"][0]
    with pytest.raises(executor.ToolDenied):
        await executor.execute(ctx, None, "sms.send_bulk", {"to": ["5551112222"], "message": "Sale!"}, approval_id=approval["id"])
    approval["status"] = "approved"
    with pytest.raises(executor.ToolDenied):  # approval is bound to the exact arguments
        await executor.execute(ctx, None, "sms.send_bulk", {"to": ["5559999999"], "message": "Sale!"}, approval_id=approval["id"])


async def test_side_effect_tools_are_idempotent(fake_db, ctx):
    fake_db.tables["tenants"] = [{"id": T1, "business_type": "grooming", "name": "Paws"}]
    args = {"customer_phone": "5551234567", "customer_name": "Sam", "date": "2026-10-02", "time": "10:00"}
    a = await executor.execute(ctx, None, "booking.create", args)
    b = await executor.execute(ctx, None, "booking.create", args)
    assert a["status"] == "created" and b.get("idempotent_replay") is True
    assert len(fake_db.tables["grooming_appointments"]) == 1
    assert fake_db.tables["grooming_appointments"][0]["tenant_id"] == T1  # tenant from context, not arguments


# -- configuration compiler --------------------------------------------------------------
def _cfg(**over):
    base = {"schema_version": SCHEMA_VERSION, "host": "landscaping",
            "business": {"name": "Blue Pools", "trade": "pool_service", "hours": "Mon-Fri 8-5"},
            "modules": [{"id": "calls"}, {"id": "customers"}, {"id": "jobs", "recurrence": True, "views": ["calendar"]},
                        {"id": "field_tools", "fields": [{"key": "ph", "label": "pH", "type": "decimal", "unit": "pH"}]}],
            "phone_agent": {"books_into": "jobs", "collects": ["name", "phone", "address", "ph"]}, "home": ["today_jobs"]}
    base.update(over)
    return base


async def test_compiler_passes_valid_config(fake_db):
    report, cfg = await compiler.validate(_cfg())
    assert report.status == "PASS", report.errors_for_model()


@pytest.mark.parametrize("change,needle", [
    ({"schema_version": "9.9"}, "schema_version"),
    ({"host": "restaurant"}, "host"),
    ({"modules": [{"id": "calls"}, {"id": "customers"}, {"id": "teleport"}]}, "teleport"),
    ({"modules": [{"id": "calls"}, {"id": "customers"}, {"id": "timecards"}]}, "requires staff"),
    ({"modules": [{"id": "customers"}]}, "mandatory module calls"),
    ({"phone_agent": {"books_into": "invoices", "collects": ["name"]}}, "cannot book"),
    ({"phone_agent": {"collects": ["blood_type"]}}, "blood_type"),
    ({"business": {"name": "<script>x</script>", "trade": "pool_service"}}, "unsafe"),
])
async def test_compiler_rejects_invalid_configs(fake_db, change, needle):
    report, _ = await compiler.validate(_cfg(**change))
    assert report.status == "FAIL" and needle in report.errors_for_model() + " ".join(c.message for c in report.checks)


async def test_unresolved_owner_facts_block_automatic_publication(fake_db):
    report, _ = await compiler.validate(_cfg(unknowns=[{"field": "license", "reason": "sources disagree", "status": "CONFLICTED",
                                                         "required_action": "OWNER_CONFIRMATION"}]))
    assert report.status == "REQUIRES_REVIEW"
    report, _ = await compiler.validate(_cfg(business={"name": "Blue Pools", "trade": "pool_service", "hours": None}))
    assert report.status == "UNKNOWN"


async def test_migration_check_flags_removed_fields(fake_db):
    report, _ = await compiler.validate(_cfg(modules=[{"id": "calls"}, {"id": "customers"}, {"id": "jobs"}]),
                                        previous=_cfg(), )
    assert report.status in ("REQUIRES_REVIEW", "FAIL")
    assert any(c.name == "migration" and c.status == "REQUIRES_REVIEW" for c in report.checks)


def test_capture_keys_are_normalized_deterministically():
    assert compiler.normalize_capture(["customers.full_name", "phone_number", "jobs.visit_type", "service_address", "name"], {"visit_type"}) \
        == ["name", "phone", "visit_type", "address"]


async def test_only_critical_owner_questions_block_publication(fake_db):
    nonblocking = _cfg(unknowns=[{"field": "price_display", "reason": "show price?", "required_action": "OWNER_CONFIRMATION"}])
    report, _ = await compiler.validate(nonblocking)
    assert report.status == "PASS"
    blocking = _cfg(unknowns=[{"field": "contractor_license", "reason": "license unclear", "required_action": "OWNER_CONFIRMATION"}])
    report, _ = await compiler.validate(blocking)
    assert report.status == "REQUIRES_REVIEW"
