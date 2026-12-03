"""Deterministic configuration compiler (sections 26 and 27).

MODEL OUTPUT -> JSON schema -> Pydantic types -> domain rules -> module
dependencies -> tenant permissions -> referential integrity -> security policy
(-> workflow simulation -> browser verification, run by the workflow).

Result: PASS | FAIL | UNKNOWN | REQUIRES_REVIEW. Nothing reaches production
unless every mandatory check passes.
"""
from __future__ import annotations

import re
from typing import Any

from pydantic import ValidationError

from .. import flags
from ..observability.context import RequestContext
from .catalog import MODULES, STANDARD_CAPTURE, VOCABULARY_KEYS, hosts_supporting
from .dsl import (SUPPORTED_SCHEMA_VERSIONS, BusinessConfig, Check, FieldDef, ModuleConfig, PhoneAgent, PlannerOutput,
                  ValidationReport, BusinessInfo, CatalogItem)

MAX_FIELDS = 12
UNSAFE = re.compile(r"<\s*script|javascript:|on\w+\s*=|<\s*iframe|\{\{|\}\}|ignore (all|previous) instructions", re.I)
URL = re.compile(r"https?://", re.I)
MANDATORY_BUSINESS = ("name", "trade")
# Owner questions only block publication when they are critical (decided by code, not the model).
BLOCKING_TERMS = ("hour", "timezone", "time_zone", "licen", "permit", "insurance", "legal", "deposit", "refund", "cancellation")


def is_blocking(u) -> bool:
    return u.status == "CONFLICTED" or (u.required_action == "OWNER_CONFIRMATION" and any(t in u.field.lower() for t in BLOCKING_TERMS))


def _strings(obj: Any, path: str = "") -> list[tuple[str, str]]:
    if isinstance(obj, str):
        return [(path, obj)]
    if isinstance(obj, dict):
        return [x for k, v in obj.items() for x in _strings(v, f"{path}.{k}" if path else k)]
    if isinstance(obj, list):
        return [x for i, v in enumerate(obj) for x in _strings(v, f"{path}[{i}]")]
    return []


async def validate(raw: dict, ctx: RequestContext | None = None, previous: dict | None = None,
                   action: str = "propose") -> tuple[ValidationReport, BusinessConfig | None]:
    checks: list[Check] = []

    def add(name: str, ok: bool | str, message: str, path: str | None = None) -> None:
        status = ok if isinstance(ok, str) else ("PASS" if ok else "FAIL")
        checks.append(Check(name=name, status=status, message=message if status != "PASS" else "ok", path=path))

    # 1-2. schema + types
    sv = raw.get("schema_version")
    add("schema_version", sv in SUPPORTED_SCHEMA_VERSIONS, f"unsupported schema_version {sv!r}", "schema_version")
    try:
        cfg = BusinessConfig.model_validate(raw)
        add("types", True, "")
    except ValidationError as e:
        for err in e.errors()[:20]:
            add("types", False, err["msg"], ".".join(str(p) for p in err["loc"]))
        return ValidationReport(status="FAIL", checks=checks), None

    enabled = cfg.enabled_ids()
    # 3. domain rules
    for m in cfg.modules:
        add("module_exists", m.id in MODULES, f"unknown module {m.id!r}", f"modules.{m.id}")
    for mid in (x.id for x in MODULES.values() if x.mandatory):
        add("mandatory_module", mid in enabled, f"mandatory module {mid} is not enabled", f"modules.{mid}")
    for m in cfg.modules:
        spec = MODULES.get(m.id)
        if not spec:
            continue
        if m.fields:
            add("fields_allowed", spec.field_capable, f"{m.id} does not support custom fields", f"modules.{m.id}.fields")
            add("field_count", len(m.fields) <= MAX_FIELDS, f"{m.id} has {len(m.fields)} fields (max {MAX_FIELDS})", f"modules.{m.id}.fields")
            keys = [f.key for f in m.fields]
            add("field_keys_unique", len(keys) == len(set(keys)), f"duplicate field keys in {m.id}", f"modules.{m.id}.fields")
            for f in m.fields:
                if f.type == "choice":
                    add("choice_values", bool(f.choices) and len(f.choices) <= 20, f"{f.key} needs 1-20 choices", f"modules.{m.id}.fields.{f.key}")
        if m.views:
            bad = [v for v in m.views if v not in spec.views]
            add("views", not bad, f"{m.id} has no view(s) {bad}", f"modules.{m.id}.views")
        if m.recurrence:
            add("recurrence", spec.recurrence_capable, f"{m.id} cannot recur", f"modules.{m.id}.recurrence")
        if spec.beta_flag and m.enabled:
            add("feature_flag", await flags.enabled(spec.beta_flag, ctx), f"{m.id} is behind flag {spec.beta_flag}", f"modules.{m.id}")
    for k in cfg.vocabulary:
        add("vocabulary", k in VOCABULARY_KEYS, f"vocabulary key {k!r} is not renameable", f"vocabulary.{k}")
    for item in cfg.catalog:
        if item.price is not None:
            add("price_source", item.price >= 0, "negative price", f"catalog.{item.name}")

    # 4. dependencies
    for mid in enabled:
        for dep in MODULES.get(mid, None).depends_on if mid in MODULES else ():
            add("dependencies", dep in enabled, f"{mid} requires {dep}", f"modules.{mid}")

    # 5. host support
    known = [m for m in enabled if m in MODULES]
    unsupported = [m for m in known if cfg.host not in MODULES[m].pages]
    if unsupported:
        alternatives = hosts_supporting(known)
        add("host_support", False, f"host {cfg.host} does not implement {unsupported}"
            + (f"; hosts that do: {alternatives}" if alternatives else "; no host implements all of them (gap request)"), "host")
    else:
        add("host_support", True, "")

    # 6. permissions
    if ctx is not None:
        need = "config.publish" if action == "publish" else "config.propose"
        allowed = ctx.can(need) if action != "publish" else (ctx.is_admin or ctx.auth_kind in ("internal", "cron"))
        add("permissions", allowed, f"caller may not {action} configurations")

    # 7. referential integrity
    pa = cfg.phone_agent
    if pa.books_into:
        ok = pa.books_into in enabled and MODULES.get(pa.books_into) is not None and MODULES[pa.books_into].phone_bookable
        add("phone_agent_target", ok, f"phone agent cannot book into {pa.books_into}", "phone_agent.books_into")
    field_keys = {f.key for m in cfg.modules for f in m.fields}
    for c in pa.collects:
        add("phone_agent_fields", c in STANDARD_CAPTURE or c in field_keys, f"phone agent collects unknown field {c!r}", "phone_agent.collects")
    widgets = {w for m in enabled if m in MODULES for w in MODULES[m].home_widgets}
    for w in cfg.home:
        add("home_widgets", w in widgets, f"home widget {w!r} needs a module that is not enabled", "home")

    # 8. security policy
    for path, text in _strings(cfg.model_dump(mode="json")):
        if UNSAFE.search(text):
            add("security", False, "unsafe content", path)
    if pa.greeting:
        add("security", not URL.search(pa.greeting), "greeting must not contain links", "phone_agent.greeting")

    # 9. migration compatibility with the currently published config
    if previous:
        prev_fields = {(m.get("id"), f.get("key")) for m in previous.get("modules", []) for f in m.get("fields", [])}
        new_fields = {(m.id, f.key) for m in cfg.modules for f in m.fields}
        removed = sorted(f"{a}.{b}" for a, b in prev_fields - new_fields)
        add("migration", "REQUIRES_REVIEW" if removed else "PASS",
            f"removes existing fields {removed}; data in them would be hidden", "modules")
        prev_mods = {m.get("id") for m in previous.get("modules", []) if m.get("enabled", True)}
        dropped = sorted(prev_mods - set(enabled))
        if dropped:
            add("migration", "REQUIRES_REVIEW", f"disables modules the business used: {dropped}", "modules")

    # 10. unresolved mandatory information
    for key in MANDATORY_BUSINESS:
        add("mandatory_info", bool(getattr(cfg.business, key)), f"business.{key} is unresolved", f"business.{key}")
    for u in cfg.unknowns:
        if is_blocking(u):
            add("unresolved", "REQUIRES_REVIEW", f"{u.field}: {u.reason}", f"unknowns.{u.field}")
        else:
            add("owner_question", "PASS", "", f"unknowns.{u.field}")  # shown to the owner on the dashboard, does not block
    if cfg.business.hours is None and pa.books_into:
        add("unresolved", "UNKNOWN", "business hours are unknown; the phone agent will not promise times", "business.hours")

    statuses = {c.status for c in checks}
    status = "FAIL" if "FAIL" in statuses else "REQUIRES_REVIEW" if "REQUIRES_REVIEW" in statuses else \
        "UNKNOWN" if "UNKNOWN" in statuses else "PASS"
    return ValidationReport(status=status, checks=checks), cfg


CAPTURE_SYNONYMS = {"full_name": "name", "customer_name": "name", "client_name": "name", "patient_name": "name", "owner_name": "name",
                    "phone_number": "phone", "customer_phone": "phone", "mobile": "phone", "email_address": "email",
                    "service_address": "address", "street_address": "address", "location": "address", "preferred_day": "preferred_date",
                    "date": "preferred_date", "time": "preferred_time", "service_type": "service", "requested_service": "service"}


def normalize_capture(keys: list[str], custom: set[str]) -> list[str]:
    """Deterministic normalization of phone-agent capture keys: drop module
    prefixes and map obvious synonyms onto standard keys. Unknown keys are kept
    so the validator still rejects them."""
    out: list[str] = []
    for k in keys:
        k = k.split(".")[-1].strip().lower()
        if k not in custom:
            k = CAPTURE_SYNONYMS.get(k, k)
        if k not in out:
            out.append(k)
    return out


def from_planner(p: PlannerOutput, *, name: str, trade: str, hours: str | None, timezone: str, tone: str,
                 version: int, owner_prices: dict[str, float] | None = None) -> dict:
    """Deterministic translation of the planner's blueprint into the DSL."""
    modules: list[ModuleConfig] = []
    for d in p.blueprint.modules:
        fields = [FieldDef(key=f.key, label=f.label, type=f.type, unit=f.unit, choices=f.choices)
                  for f in p.fields if f.module_id == d.module_id]
        spec = MODULES.get(d.module_id)
        modules.append(ModuleConfig(id=d.module_id, enabled=d.enabled, statuses=p.statuses.get(d.module_id, []), fields=fields,
                                    recurrence=d.module_id in p.recurrence, confidence=d.confidence, evidence_ids=d.evidence_ids,
                                    reason=p.explanations.get(d.module_id), views=list(spec.views[:1]) if spec and spec.views else []))
    widgets = [w for m in modules if m.enabled and m.id in MODULES for w in MODULES[m.id].home_widgets][:4]
    prices = owner_prices or {}
    cfg = BusinessConfig(
        version=version, host=p.host, business=BusinessInfo(name=name, trade=trade, tone=tone if tone in ("friendly", "professional", "luxury", "casual") else "friendly",
                                                             hours=hours, timezone=timezone),
        vocabulary={k: v for k, v in p.vocabulary.items()}, modules=modules,
        catalog=[CatalogItem(name=n, price=prices.get(n)) for n in p.catalog_items[:50]],
        phone_agent=PhoneAgent(books_into=p.phone_agent_books_into,
                               collects=normalize_capture(p.phone_agent_collects, {f.key for m in modules for f in m.fields}), never=p.phone_agent_never,
                               greeting=p.greeting), home=widgets, unknowns=p.unknowns)
    return cfg.model_dump(mode="json")
