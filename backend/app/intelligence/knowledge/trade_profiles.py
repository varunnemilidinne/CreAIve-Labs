"""Versioned trade knowledge. A profile is never overwritten: each change is a
new version with its sources and claims. `latest()` prefers the newest
verified version; drafts are used only when nothing is verified."""
from __future__ import annotations

from datetime import datetime, timezone

from pydantic import BaseModel, Field

from ..db.client import db
from . import documents


class TradeProfile(BaseModel):
    trade: str
    display_name: str
    summary: str
    workflows: list[str] = Field(default_factory=list)
    vocabulary: dict[str, str] = Field(default_factory=dict)          # generic term -> trade term
    common_modules: list[str] = Field(default_factory=list)
    custom_fields: list[dict] = Field(default_factory=list)           # {module, key, label, type, unit?}
    phone_agent_collects: list[str] = Field(default_factory=list)
    compliance_notes: list[str] = Field(default_factory=list)
    unknowns: list[str] = Field(default_factory=list)


def slug(trade: str) -> str:
    return "_".join("".join(ch if ch.isalnum() else " " for ch in trade.lower()).split())[:60] or "other"


async def latest(trade: str) -> dict | None:
    rows = await db().select("kb_trade_profiles", "*", {"trade": f"eq.{slug(trade)}", "status": "neq.deprecated"},
                             order="version.desc", limit=10)
    verified = [r for r in rows if r["status"] == "verified"]
    return (verified or rows or [None])[0]


async def save(profile: TradeProfile, *, status: str, confidence: float, source_ids: list[str], claim_ids: list[str],
               created_by: str) -> dict:
    t = slug(profile.trade)
    prev = await db().select("kb_trade_profiles", "version", {"trade": f"eq.{t}"}, order="version.desc", limit=1)
    version = (prev[0]["version"] + 1) if prev else 1
    row = {"trade": t, "version": version, "status": status, "profile": profile.model_dump(), "confidence": confidence,
           "source_ids": source_ids, "claim_ids": claim_ids, "created_by": created_by,
           "last_verified": datetime.now(timezone.utc).isoformat() if status == "verified" else None}
    saved = (await db().insert("kb_trade_profiles", row))[0]
    text = (f"{profile.display_name}: {profile.summary}\n\nWorkflows: " + "; ".join(profile.workflows)
            + "\n\nCommon modules: " + ", ".join(profile.common_modules)
            + "\n\nVocabulary: " + ", ".join(f"{k} = {v}" for k, v in profile.vocabulary.items())
            + "\n\nFields: " + ", ".join(f"{f.get('label')} ({f.get('type')})" for f in profile.custom_fields)
            + "\n\nCompliance: " + "; ".join(profile.compliance_notes))
    await documents.ingest("trade_profile", f"Trade profile: {profile.display_name} v{version}", text, trade=t,
                           metadata={"version": version, "status": status}, replace_key=f"trade_profile:{t}")
    return saved
