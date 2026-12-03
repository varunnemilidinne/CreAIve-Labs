"""Configuration tools and provisioning.

config.validate  read-only compile of a proposed configuration
config.propose   store a draft version (no effect on the live dashboard)
config.publish   critical: always goes through a human approval gate when an
                 agent asks for it. The onboarding workflow publishes directly
                 only when every mandatory check is PASS.
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field

from ...db.client import db
from ...observability.context import RequestContext
from ...validation import compiler
from ...validation.catalog import FEATURE_FLAGS
from ..registry import ToolSpec, register


async def current_published(tenant_id: str) -> dict | None:
    rows = await db().select("kb_business_configs", "config,version", {"tenant_id": f"eq.{tenant_id}", "status": "eq.published"},
                             order="version.desc", limit=1)
    return rows[0]["config"] if rows else None


async def next_version(tenant_id: str) -> int:
    rows = await db().select("kb_business_configs", "version", {"tenant_id": f"eq.{tenant_id}"}, order="version.desc", limit=1)
    return (rows[0]["version"] + 1) if rows else 1


async def store_draft(ctx: RequestContext, config: dict, report: dict, status: str, explanation: dict | None = None) -> dict:
    version = config.get("version") or await next_version(ctx.tenant_id)
    config = {**config, "version": version}
    return (await db().insert("kb_business_configs", {
        "tenant_id": ctx.tenant_id, "version": version, "schema_version": config.get("schema_version", "1.0"), "config": config,
        "status": status, "validation": report, "explanation": explanation, "created_by": ctx.user_id or ctx.auth_kind,
        "trace_id": ctx.trace_id, "workflow_id": ctx.workflow_id}))[0]


async def publish(ctx: RequestContext, config_id: str) -> dict:
    """Provisioning: mirror the validated config to the tenant's live settings."""
    row = await db().one("kb_business_configs", "*", {"id": f"eq.{config_id}", "tenant_id": f"eq.{ctx.tenant_id}"})
    if not row:
        return {"status": "not_found"}
    report, _ = await compiler.validate(row["config"], ctx, previous=await current_published(ctx.tenant_id), action="publish")
    if report.status != "PASS":
        return {"status": "blocked", "validation": report.status, "failures": [c.model_dump() for c in report.failures]}
    cfg = row["config"]
    enabled = {m["id"] for m in cfg["modules"] if m.get("enabled", True)}
    settings_patch: dict[str, Any] = {"tenant_id": ctx.tenant_id, "dashboard_config": cfg,
                                      "updated_at": datetime.now(timezone.utc).isoformat()}
    for module_id, column in FEATURE_FLAGS.items():
        settings_patch[column] = module_id in enabled
    await db().upsert("tenant_settings", settings_patch, on_conflict="tenant_id")
    now = datetime.now(timezone.utc).isoformat()
    await db().update("kb_business_configs", {"status": "superseded"}, {"tenant_id": f"eq.{ctx.tenant_id}", "status": "eq.published"}, returning=False)
    await db().update("kb_business_configs", {"status": "published", "published_at": now}, {"id": f"eq.{config_id}"}, returning=False)
    return {"status": "published", "config_id": config_id, "version": row["version"], "host": cfg["host"],
            "dashboard": f"/dashboard/{cfg['host']}", "modules": sorted(enabled)}


class ValidateConfig(BaseModel):
    config: dict


async def validate_config(ctx: RequestContext, a: ValidateConfig) -> dict:
    report, _ = await compiler.validate(a.config, ctx, previous=await current_published(ctx.tenant_id) if ctx.tenant_id else None)
    return {"status": report.status, "failures": [c.model_dump() for c in report.failures]}


class ProposeConfig(BaseModel):
    config: dict
    explanation: dict | None = None


async def propose_config(ctx: RequestContext, a: ProposeConfig) -> dict:
    report, _ = await compiler.validate(a.config, ctx, previous=await current_published(ctx.tenant_id))
    status = {"PASS": "validated", "FAIL": "rejected"}.get(report.status, "requires_review")
    row = await store_draft(ctx, a.config, report.model_dump(), status, a.explanation)
    return {"config_id": row["id"], "version": row["version"], "status": status, "validation": report.status,
            "failures": [c.model_dump() for c in report.failures]}


class PublishConfig(BaseModel):
    config_id: str = Field(min_length=10, max_length=64)


async def publish_config(ctx: RequestContext, a: PublishConfig) -> dict:
    return await publish(ctx, a.config_id)


CKW = ("configure", "configuration", "setup", "module", "dashboard", "enable", "disable", "publish")
register(ToolSpec("config.validate", "config", "Validate a proposed business configuration without saving it.", ValidateConfig,
                  validate_config, ("config.read",), roles=("planner", "verifier", "system", "assistant"), keywords=CKW))
register(ToolSpec("config.propose", "config", "Save a proposed configuration as a draft version.", ProposeConfig, propose_config,
                  ("config.propose",), risk_level="medium", read_only=False, roles=("planner", "system"), keywords=CKW))
register(ToolSpec("config.publish", "config", "Publish a validated configuration to the live dashboard. Requires human approval.",
                  PublishConfig, publish_config, ("config.publish",), risk_level="critical", read_only=False,
                  requires_confirmation=True, roles=("planner", "system"), keywords=CKW))
