"""Selective answering. Every reasoning agent returns ANSWER | ABSTAIN | ESCALATE |
RESEARCH_MORE; code applies task-specific thresholds (never "answer everything")."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

Decision = Literal["ANSWER", "ABSTAIN", "ESCALATE", "RESEARCH_MORE"]
Band = Literal["HIGH", "MEDIUM", "LOW"]


@dataclass(frozen=True)
class TaskPolicy:
    """Thresholds per task. min_evidence: evidence units needed to answer; the
    selective-accuracy floor and false-confidence ceiling gate releases."""
    task_type: str
    min_evidence: int
    min_selective_accuracy: float
    max_false_confidence: float
    min_coverage: float
    escalate_on_conflict: bool = True
    side_effects: bool = False     # actions reaching customers need earned autonomy


POLICIES: dict[str, TaskPolicy] = {p.task_type: p for p in [
    TaskPolicy("phone_intake", min_evidence=2, min_selective_accuracy=0.95, max_false_confidence=0.03, min_coverage=0.75, side_effects=True),
    TaskPolicy("brain_answer", min_evidence=1, min_selective_accuracy=0.95, max_false_confidence=0.03, min_coverage=0.70),
    TaskPolicy("knowledge_answer", min_evidence=1, min_selective_accuracy=0.95, max_false_confidence=0.03, min_coverage=0.60),
    TaskPolicy("os_generation", min_evidence=0, min_selective_accuracy=0.90, max_false_confidence=0.05, min_coverage=0.80),
    TaskPolicy("trade_classification", min_evidence=1, min_selective_accuracy=0.95, max_false_confidence=0.03, min_coverage=0.80),
    TaskPolicy("weekly_volume", min_evidence=4, min_selective_accuracy=0.80, max_false_confidence=0.10, min_coverage=0.50),
    TaskPolicy("automation", min_evidence=0, min_selective_accuracy=0.98, max_false_confidence=0.01, min_coverage=0.90, side_effects=True),
]}


def band(evidence_units: int, verified: int, conflicts: int) -> Band:
    """Evidence strength shown instead of a number until calibration data exists."""
    if conflicts:
        return "LOW"
    if verified >= 2 or evidence_units >= 4:
        return "HIGH"
    if verified >= 1 or evidence_units >= 2:
        return "MEDIUM"
    return "LOW"


def decide(task_type: str, *, evidence_units: int, conflicts: int = 0, model_decision: Decision | None = None,
           research_allowed: bool = False) -> Decision:
    """Code has the last word: a model may abstain on its own, but it cannot answer below the evidence floor."""
    p = POLICIES[task_type]
    if model_decision in ("ABSTAIN", "ESCALATE"):
        return model_decision
    if conflicts and p.escalate_on_conflict:
        return "ESCALATE"
    if evidence_units < p.min_evidence:
        return "RESEARCH_MORE" if research_allowed else "ABSTAIN"
    return model_decision or "ANSWER"


def selective_metrics(rows: list[dict]) -> dict:
    """rows: {decision, correct (bool|None for unresolved), confident (bool)}. Only resolved rows count."""
    resolved = [r for r in rows if r.get("correct") is not None or r["decision"] != "ANSWER"]
    n = len(resolved)
    answered = [r for r in resolved if r["decision"] == "ANSWER"]
    correct = [r for r in answered if r.get("correct")]
    false_conf = [r for r in answered if r.get("correct") is False and r.get("confident")]
    return {
        "n": n,
        "coverage": round(len(answered) / n, 4) if n else None,
        "selective_accuracy": round(len(correct) / len(answered), 4) if answered else None,
        "abstention_rate": round(sum(r["decision"] == "ABSTAIN" for r in resolved) / n, 4) if n else None,
        "escalation_rate": round(sum(r["decision"] == "ESCALATE" for r in resolved) / n, 4) if n else None,
        "research_rate": round(sum(r["decision"] == "RESEARCH_MORE" for r in resolved) / n, 4) if n else None,
        "false_confidence_rate": round(len(false_conf) / len(answered), 4) if answered else None,
    }


def gate(task_type: str, m: dict) -> list[dict]:
    p = POLICIES[task_type]
    checks = []
    for metric, op, bound in (("selective_accuracy", ">=", p.min_selective_accuracy), ("false_confidence_rate", "<=", p.max_false_confidence),
                              ("coverage", ">=", p.min_coverage)):
        v = m.get(metric)
        ok = v is not None and (v >= bound if op == ">=" else v <= bound)
        checks.append({"metric": metric, "value": v, "bound": f"{op} {bound}", "ok": ok})
    return checks
