"""Claim store: atomic facts with scope, status, confidence, validity and
evidence, plus deterministic conflict handling (section 13).

Functional predicates (one true value: hours, phone, service radius, license
requirement...) conflict when two different values are asserted. Conflicts are
never resolved by picking one silently: both claims become CONFLICTED and a
conflict record says what would resolve it (owner confirmation or a fresher,
more authoritative source). Only an owner-confirmed claim supersedes.
Multi-valued predicates (offers, commonly_uses, requires_field...) accumulate.
"""
from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field

from ..db.client import db, in_list
from ..retrieval.embeddings import embed_one, to_pgvector
from . import versions
from .confidence import QUESTION_TYPE_BY_SCOPE, Evidence, action_for, combine, status_for
from .sources import independent_key

FUNCTIONAL_PREDICATES = {
    "hours", "business_hours", "phone", "email", "address", "service_radius", "service_area", "timezone",
    "employee_count", "owner_name", "license_required", "license_type", "price", "base_price", "deposit_required",
    "booking_lead_time", "cancellation_policy", "founded_year", "legal_name", "website",
}
CRITICAL_PREDICATES = {"license_required", "license_type", "price", "base_price", "deposit_required", "hours",
                       "business_hours", "cancellation_policy", "phone", "address"}


class EvidenceIn(BaseModel):
    source_id: str
    source_type: str
    url: str | None = None
    evidence_text: str
    evidence_start: int | None = None
    evidence_end: int | None = None
    directness: float = Field(ge=0, le=1, default=1.0)
    retrieved_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    business_specific: bool = True


class ClaimIn(BaseModel):
    subject_type: str
    subject_id: str
    predicate: str
    object_type: str
    object_value: Any
    statement: str
    scope: str
    tenant_id: str | None = None
    customer_id: str | None = None
    trade: str | None = None
    freshness_policy: str = "long"
    valid_until: datetime | None = None
    evidence: list[EvidenceIn] = Field(default_factory=list)
    functional: bool | None = None  # default: predicate in FUNCTIONAL_PREDICATES


class ClaimResult(BaseModel):
    claim: dict
    action: str
    conflict_with: list[dict] = Field(default_factory=list)
    resolution_required: str | None = None
    created: bool = True


def _norm(v: Any) -> str:
    if isinstance(v, str):
        return " ".join(v.lower().split())
    return json.dumps(v, sort_keys=True, default=str).lower()


def _key_filters(c: ClaimIn) -> dict:
    f = {"subject_type": f"eq.{c.subject_type}", "subject_id": f"eq.{c.subject_id}", "predicate": f"eq.{c.predicate}",
         "scope": f"eq.{c.scope}", "status": "not.in.(\"EXPIRED\")"}
    f["tenant_id"] = f"eq.{c.tenant_id}" if c.tenant_id else "is.null"
    f["customer_id"] = f"eq.{c.customer_id}" if c.customer_id else "is.null"
    return f


async def _evidence_for(claim_id: str) -> list[Evidence]:
    rows = await db().select("kb_claim_sources", "source_id,directness,created_at", {"claim_id": f"eq.{claim_id}"})
    if not rows:
        return []
    srcs = {s["id"]: s for s in await db().select("kb_sources", "id,source_type,url,retrieved_at,tenant_id",
                                                  {"id": in_list([r["source_id"] for r in rows])})}
    out = []
    for r in rows:
        s = srcs.get(r["source_id"])
        if not s:
            continue
        out.append(Evidence(source_type=s["source_type"], directness=float(r["directness"]),
                            retrieved_at=datetime.fromisoformat(str(s["retrieved_at"]).replace("Z", "+00:00")),
                            independent_key=independent_key(s.get("url"), s["source_type"])))
    return out


async def _attach(claim_id: str, qtype: str, policy: str, evidence: list[EvidenceIn]) -> None:
    from .confidence import evidence_score
    rows = []
    for e in evidence:
        ev = Evidence(e.source_type, e.directness, e.retrieved_at, independent_key(e.url, e.source_type), e.business_specific)
        from .confidence import authority, freshness
        rows.append({"claim_id": claim_id, "source_id": e.source_id, "evidence_text": e.evidence_text[:2000],
                     "evidence_start": e.evidence_start, "evidence_end": e.evidence_end,
                     "source_authority": authority(qtype, e.source_type), "directness": e.directness,
                     "freshness": round(freshness(e.retrieved_at, policy), 4),
                     "confidence_contribution": round(evidence_score(qtype, ev, policy), 4)})
    if rows:
        await db().upsert("kb_claim_sources", rows, on_conflict="claim_id,source_id")


async def save_claim(c: ClaimIn) -> ClaimResult:
    qtype = QUESTION_TYPE_BY_SCOPE.get(c.scope, "trade_norm")
    functional = c.functional if c.functional is not None else c.predicate in FUNCTIONAL_PREDICATES
    now = datetime.now(timezone.utc).isoformat()
    existing = await db().select("kb_claims", "*", _key_filters(c))
    same = next((x for x in existing if _norm(x["object_value"]) == _norm(c.object_value)), None)
    owner = any(e.source_type == "OWNER" and e.directness >= 0.99 for e in c.evidence)

    if same:
        await _attach(same["id"], qtype, c.freshness_policy, c.evidence)
        ev = await _evidence_for(same["id"])
        conf = combine(qtype, ev, c.freshness_policy)
        conflicted = same["status"] == "CONFLICTED" and not owner
        patch = {"confidence": conf, "status": status_for(conf, conflicted, owner or same["status"] == "OWNER_CONFIRMED"),
                 "last_verified": now, "updated_at": now}
        claim = (await db().update("kb_claims", patch, {"id": f"eq.{same['id']}"}))[0]
        if owner:
            await _supersede_others(claim, existing)
        await versions.bump(c.tenant_id)
        return ClaimResult(claim=claim, action=action_for(conf, conflicted).value, created=False)

    evidence = [Evidence(e.source_type, e.directness, e.retrieved_at, independent_key(e.url, e.source_type), e.business_specific)
                for e in c.evidence]
    conf = combine(qtype, evidence, c.freshness_policy)
    rivals = [x for x in existing if functional]
    conflicted = bool(rivals) and not owner
    emb = await embed_one(c.statement)
    row = {
        "tenant_id": c.tenant_id, "customer_id": c.customer_id, "trade": c.trade, "subject_type": c.subject_type,
        "subject_id": c.subject_id, "predicate": c.predicate, "object_type": c.object_type, "object_value": c.object_value,
        "statement": c.statement[:1000], "scope": c.scope, "status": status_for(conf, conflicted, owner),
        "confidence": conf, "valid_until": c.valid_until.isoformat() if c.valid_until else None,
        "freshness_policy": c.freshness_policy, "embedding": to_pgvector(emb), "last_verified": now,
    }
    claim = (await db().insert("kb_claims", row))[0]
    await _attach(claim["id"], qtype, c.freshness_policy, c.evidence)
    result = ClaimResult(claim=claim, action=action_for(conf, conflicted, c.predicate in CRITICAL_PREDICATES).value)
    if owner and existing:
        await _supersede_others(claim, existing)
    elif conflicted:
        for r in rivals:
            if r["status"] != "CONFLICTED":
                await db().update("kb_claims", {"status": "CONFLICTED", "updated_at": now}, {"id": f"eq.{r['id']}"}, returning=False)
        result.conflict_with = [{"id": r["id"], "object_value": r["object_value"], "confidence": r["confidence"]} for r in rivals]
        result.resolution_required = "OWNER_CONFIRMATION" if c.predicate in CRITICAL_PREDICATES else "FRESH_VERIFICATION"
    await versions.bump(c.tenant_id)
    return result


async def _supersede_others(winner: dict, existing: list[dict]) -> None:
    now = datetime.now(timezone.utc).isoformat()
    for x in existing:
        if x["id"] != winner["id"] and _norm(x["object_value"]) != _norm(winner["object_value"]):
            await db().update("kb_claims", {"status": "EXPIRED", "valid_until": now, "updated_at": now}, {"id": f"eq.{x['id']}"}, returning=False)
    if winner.get("status") != "OWNER_CONFIRMED":
        await db().update("kb_claims", {"status": "OWNER_CONFIRMED", "confidence": 1.0}, {"id": f"eq.{winner['id']}"}, returning=False)


async def conflicts(tenant_id: str | None = None, trade: str | None = None, limit: int = 100) -> list[dict]:
    f = {"status": "eq.CONFLICTED"}
    if tenant_id:
        f["tenant_id"] = f"eq.{tenant_id}"
    if trade:
        f["trade"] = f"eq.{trade}"
    return await db().select("kb_claims", "id,subject_type,subject_id,predicate,object_value,statement,confidence,scope,tenant_id,trade,updated_at",
                             f, order="updated_at.desc", limit=limit)


async def with_evidence(claim_ids: list[str]) -> list[dict]:
    """Claims + their evidence and sources, for citations and explainability."""
    if not claim_ids:
        return []
    claims = await db().select("kb_claims", "id,statement,predicate,object_value,status,confidence,scope,last_verified,valid_until",
                               {"id": in_list(claim_ids)})
    ev = await db().select("kb_claim_sources", "claim_id,source_id,evidence_text,confidence_contribution", {"claim_id": in_list(claim_ids)})
    src_ids = list({e["source_id"] for e in ev})
    srcs = {s["id"]: s for s in (await db().select("kb_sources", "id,source_type,url,title,publisher,retrieved_at", {"id": in_list(src_ids)}) if src_ids else [])}
    for c in claims:
        c["evidence"] = [{**e, "source": srcs.get(e["source_id"])} for e in ev if e["claim_id"] == c["id"]]
    return claims
