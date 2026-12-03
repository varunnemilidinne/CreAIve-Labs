"""Confidence engine (section 14). Confidence is computed from evidence, never
taken from the model's self-assessment.

Per evidence unit:   authority(question type, source class) x directness x freshness
Across sources:      noisy-OR of independent sources (agreement raises confidence)
Guards:              trade norms need 2+ independent sources to exceed 0.80;
                     competitor evidence never makes a business-specific fact;
                     owner-confirmed facts are 1.0.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timezone
from enum import Enum

QUESTION_TYPE_BY_SCOPE = {
    "OWNER": "business_fact", "BUSINESS": "business_fact", "LOCATION": "business_fact",
    "CUSTOMER": "customer_fact", "REGULATION": "regulation", "TRADE": "trade_norm", "PRODUCT": "product_fact",
}

AUTHORITY: dict[str, dict[str, float]] = {
    "business_fact": {"OWNER": 1.0, "OFFICIAL_BUSINESS": 0.9, "DIRECTORY": 0.65, "INTERNAL": 0.7, "DOCUMENT": 0.6,
                      "GOVERNMENT": 0.6, "REGULATOR": 0.6, "TRADE_ASSOCIATION": 0.3, "BLOG": 0.25, "COMPETITOR": 0.0, "OTHER": 0.25},
    "customer_fact": {"OWNER": 1.0, "INTERNAL": 0.9, "DOCUMENT": 0.6, "OFFICIAL_BUSINESS": 0.5, "OTHER": 0.2,
                      "DIRECTORY": 0.1, "BLOG": 0.0, "COMPETITOR": 0.0, "GOVERNMENT": 0.2, "REGULATOR": 0.2, "TRADE_ASSOCIATION": 0.0},
    "regulation": {"GOVERNMENT": 1.0, "REGULATOR": 0.95, "TRADE_ASSOCIATION": 0.6, "DOCUMENT": 0.55, "INTERNAL": 0.5,
                   "OWNER": 0.4, "OFFICIAL_BUSINESS": 0.3, "BLOG": 0.2, "DIRECTORY": 0.2, "COMPETITOR": 0.1, "OTHER": 0.2},
    "trade_norm": {"TRADE_ASSOCIATION": 0.85, "INTERNAL": 0.8, "GOVERNMENT": 0.7, "REGULATOR": 0.7, "COMPETITOR": 0.6,
                   "DOCUMENT": 0.6, "OFFICIAL_BUSINESS": 0.5, "OWNER": 0.5, "BLOG": 0.45, "DIRECTORY": 0.4, "OTHER": 0.35},
    "product_fact": {"INTERNAL": 1.0, "DOCUMENT": 0.8, "OWNER": 0.6, "OTHER": 0.3, "OFFICIAL_BUSINESS": 0.3, "BLOG": 0.2,
                     "DIRECTORY": 0.2, "COMPETITOR": 0.2, "GOVERNMENT": 0.3, "REGULATOR": 0.3, "TRADE_ASSOCIATION": 0.3},
}

HALF_LIFE_DAYS = {"volatile": 30, "periodic": 365, "long": 3650, "event": None}


class Action(str, Enum):
    AUTO = "AUTO"                                  # >= 0.90: automatic recommendation permitted
    RECOMMEND_WITH_EVIDENCE = "RECOMMEND_WITH_EVIDENCE"  # 0.75-0.89
    RETRIEVE_MORE = "RETRIEVE_MORE"                # 0.50-0.74
    UNKNOWN = "UNKNOWN"                            # < 0.50
    ASK_OWNER = "ASK_OWNER"                        # critical conflict


@dataclass(frozen=True)
class Evidence:
    source_type: str
    directness: float          # 1.0 explicit statement, 0.6 implied, 0.3 tangential
    retrieved_at: datetime
    independent_key: str       # e.g. registrable domain; same key = not independent
    business_specific: bool = True


def authority(question_type: str, source_type: str) -> float:
    return AUTHORITY.get(question_type, AUTHORITY["trade_norm"]).get(source_type, 0.2)


def freshness(retrieved_at: datetime, policy: str, now: datetime | None = None) -> float:
    half = HALF_LIFE_DAYS.get(policy)
    if half is None:
        return 1.0
    now = now or datetime.now(timezone.utc)
    age_days = max(0.0, (now - retrieved_at).total_seconds() / 86400)
    return math.pow(0.5, age_days / half)


def evidence_score(question_type: str, e: Evidence, policy: str, now: datetime | None = None) -> float:
    a = authority(question_type, e.source_type)
    if question_type in ("business_fact", "customer_fact") and not e.business_specific:
        a *= 0.3  # general statements say little about this specific business
    return max(0.0, min(1.0, a * e.directness * freshness(e.retrieved_at, policy, now)))


def combine(question_type: str, evidence: list[Evidence], policy: str, now: datetime | None = None) -> float:
    if not evidence:
        return 0.0
    if any(e.source_type == "OWNER" and e.directness >= 0.99 for e in evidence) and question_type != "regulation":
        return 1.0
    best_per_source: dict[str, float] = {}
    for e in evidence:
        s = evidence_score(question_type, e, policy, now)
        best_per_source[e.independent_key] = max(best_per_source.get(e.independent_key, 0.0), s)
    conf = 1.0 - math.prod(1.0 - s for s in best_per_source.values())
    if question_type == "trade_norm" and len(best_per_source) < 2:
        conf = min(conf, 0.80)
    return round(min(conf, 0.99), 4)


def status_for(confidence: float, conflicted: bool = False, owner_confirmed: bool = False) -> str:
    if owner_confirmed:
        return "OWNER_CONFIRMED"
    if conflicted:
        return "CONFLICTED"
    if confidence >= 0.90:
        return "VERIFIED"
    if confidence >= 0.50:
        return "INFERRED"
    return "UNKNOWN"


def action_for(confidence: float, conflicted: bool = False, critical: bool = False) -> Action:
    if conflicted:
        return Action.ASK_OWNER if critical else Action.RETRIEVE_MORE
    if confidence >= 0.90:
        return Action.AUTO
    if confidence >= 0.75:
        return Action.RECOMMEND_WITH_EVIDENCE
    if confidence >= 0.50:
        return Action.RETRIEVE_MORE
    return Action.UNKNOWN
