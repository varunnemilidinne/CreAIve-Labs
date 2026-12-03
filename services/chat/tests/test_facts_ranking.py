import json
import pathlib

from creaive_chat.facts import facts_for
from creaive_chat.policy import route_intent

GOLDEN = pathlib.Path(__file__).resolve().parents[1] / "evals" / "golden.v1.json"


def test_question_ranks_matching_fact_into_evidence():
    got = [f.id for f in facts_for({"product"}, 6, "Can it scan receipts?")]
    assert "operations" in got


def test_every_golden_expected_fact_is_retrieved():
    cases = [c for c in json.loads(GOLDEN.read_text())["cases"] if c["expect"].get("expected_sources")]
    for c in cases:
        got = {f"fact:{f.id}" for f in facts_for({route_intent(c["message"])}, 6, c["message"])}
        assert set(c["expect"]["expected_sources"]) <= got, c["id"]


def test_without_question_order_is_unchanged():
    assert [f.id for f in facts_for({"product"}, 3)] == ["about", "own_dashboard", "trades_generated"]



def test_security_questions_find_the_security_facts():
    from creaive_chat.facts import facts_for
    for q, want in [("is my customer data secure", "security"), ("do you back up my data", "security_backups"),
                    ("do you sell my customers data", "privacy"), ("can I delete my data", "privacy")]:
        ids = [f.id for f in facts_for({"general"}, 6, q)]
        assert want in ids[:3], (q, ids)
