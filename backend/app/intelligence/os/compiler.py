"""Deterministic validation of OS blueprints. Nothing is published unless every
mandatory check passes; the model never decides whether its own design is legal."""
from __future__ import annotations

import re
from typing import Any

from pydantic import ValidationError

from ..validation.compiler import URL, _strings, is_blocking
from ..validation.dsl import Check, ValidationReport
from .records import coerce
from .blueprint import ACCENTS, FEATURES, ICONS, MANDATORY_FEATURES, OSBlueprint

LIMITS = {"entities": 10, "fields": 20, "pages": 14, "home": 6, "automations": 10, "choices": 20, "nav_groups": 6}
# Same as the config compiler, except {{placeholders}} are allowed (templates use them).
UNSAFE = re.compile(r"<\s*script|javascript:|on\w+\s*=|<\s*iframe|ignore (all|previous) instructions", re.I)
PLACEHOLDER = re.compile(r"\{\{\s*([a-z0-9_.]+)\s*\}\}")
TERMS = {"customer", "customers", "staff_member", "staff"}
NUMERIC = {"number", "decimal", "money"}
DATEISH = {"date", "datetime"}
BUILTIN_PLACEHOLDERS = {"business.name", "customer.name", "status", "date"}


TEXTUAL = {"text", "long_text", "address"}


def compatible(src: str, dst: str) -> bool:
    """Can a create_record automation copy a value of type src into a field of type dst?"""
    if src == dst:
        return True
    if dst in TEXTUAL:
        return src not in ("reference", "photo", "multi_choice")
    return (src, dst) in {("datetime", "date"), ("number", "decimal"), ("number", "money"), ("decimal", "money"), ("money", "decimal"),
                          ("choice", "text")}


def validate_blueprint(raw: dict) -> tuple[ValidationReport, OSBlueprint | None]:
    checks: list[Check] = []

    def add(name: str, ok: bool | str, message: str, path: str | None = None) -> None:
        status = ok if isinstance(ok, str) else ("PASS" if ok else "FAIL")
        checks.append(Check(name=name, status=status, message=message if status != "PASS" else "ok", path=path))

    try:
        bp = OSBlueprint.model_validate(raw)
        add("types", True, "")
    except ValidationError as e:
        for err in e.errors()[:25]:
            add("types", False, err["msg"], ".".join(str(p) for p in err["loc"]))
        return ValidationReport(status="FAIL", checks=checks), None

    ents = {e.id: e for e in bp.entities}
    pages = {p.id: p for p in bp.pages}
    add("entity_ids_unique", len(ents) == len(bp.entities), "duplicate entity ids", "entities")
    add("page_ids_unique", len(pages) == len(bp.pages), "duplicate page ids", "pages")
    for k, n in (("entities", len(bp.entities)), ("pages", len(bp.pages)), ("home", len(bp.home)),
                 ("automations", len(bp.automations)), ("nav_groups", len(bp.nav))):
        add("limits", n <= LIMITS[k], f"{k}: {n} (max {LIMITS[k]})", k)
    add("brand", bp.brand.accent in ACCENTS, f"accent must be one of {ACCENTS}", "brand.accent")
    add("brand", bp.brand.icon in ICONS, f"icon must be one of {ICONS}", "brand.icon")
    for k in bp.terms:
        add("terms", k in TERMS, f"term {k!r} is not one of {sorted(TERMS)}", f"terms.{k}")

    customers = [e for e in bp.entities if e.role == "customer"]
    add("customer_entity", len(customers) == 1, "exactly one entity must have role customer", "entities")
    work = [e for e in bp.entities if e.role == "work"]
    add("work_entity", len(work) >= 1, "at least one entity must have role work (the jobs, visits or appointments)", "entities")
    customer_id = customers[0].id if len(customers) == 1 else None

    for e in bp.entities:
        p = f"entities.{e.id}"
        fields = {f.key: f for f in e.fields}
        add("fields_unique", len(fields) == len(e.fields), "duplicate field keys", p)
        add("limits", 1 <= len(e.fields) <= LIMITS["fields"], f"{len(e.fields)} fields (1-{LIMITS['fields']})", p)
        add("entity_icon", e.icon in ICONS, f"icon {e.icon!r} is not allowed", f"{p}.icon")
        add("title_field", e.title_field in fields and fields[e.title_field].type in ("text", "reference", "date", "datetime", "choice"),
            f"title_field {e.title_field!r} must be an existing text/reference/date/choice field", f"{p}.title_field")
        if e.date_field:
            add("date_field", e.date_field in fields and fields[e.date_field].type in DATEISH,
                f"date_field {e.date_field!r} must be an existing date or datetime field", f"{p}.date_field")
        if e.role in ("work", "log"):
            add("date_field", bool(e.date_field), f"{e.role} entity needs a date_field", f"{p}.date_field")
        if e.role == "customer":
            add("customer_contact", any(f.type == "phone" for f in e.fields), "customer entity needs a phone field", p)
        elif e.role in ("work", "estimate", "invoice", "asset"):
            add("customer_link", bool(e.customer_field), f"{e.role} entity needs customer_field", f"{p}.customer_field")
        if e.customer_field:
            cf = fields.get(e.customer_field)
            add("customer_link", bool(cf and cf.type == "reference" and cf.ref_entity == customer_id),
                f"customer_field {e.customer_field!r} must be a reference to {customer_id}", f"{p}.customer_field")
        if e.recurring:
            add("recurring", e.role == "work" and bool(e.date_field) and any(s.done for s in e.statuses),
                "only work entities with a date_field and a done status can recur", f"{p}.recurring")
        sids = [s.id for s in e.statuses]
        add("statuses_unique", len(sids) == len(set(sids)), "duplicate status ids", f"{p}.statuses")
        if e.role in ("work", "estimate", "invoice"):
            add("statuses", len(e.statuses) >= 2, f"{e.role} entity needs at least 2 statuses", f"{p}.statuses")
        for f in e.fields:
            fp = f"{p}.fields.{f.key}"
            if f.type in ("choice", "multi_choice"):
                add("choices", bool(f.choices) and len(f.choices) <= LIMITS["choices"] and len(set(f.choices)) == len(f.choices),
                    "choice fields need 1-20 unique choices", fp)
            elif f.choices:
                add("choices", False, "only choice fields take choices", fp)
            if f.type == "reference":
                add("reference", f.ref_entity in ents and f.ref_entity != e.id, f"reference to unknown entity {f.ref_entity!r}", fp)
            elif f.ref_entity:
                add("reference", False, "only reference fields take ref_entity", fp)
            if f.safe_min is not None or f.safe_max is not None:
                add("thresholds", f.type in NUMERIC and (f.safe_min is None or f.safe_max is None or f.safe_min < f.safe_max),
                    "safe range needs a numeric field and min < max", fp)

    for pg in bp.pages:
        p = f"pages.{pg.id}"
        e = ents.get(pg.entity)
        add("page_entity", e is not None, f"page uses unknown entity {pg.entity!r}", p)
        if not e:
            continue
        keys = {f.key for f in e.fields}
        bad = [c for c in pg.columns if c not in keys]
        add("page_columns", not bad, f"unknown columns {bad}", p)
        if pg.view == "board":
            add("page_view", len(e.statuses) >= 2, "board view needs an entity with statuses", p)
        if pg.view in ("calendar", "log"):
            add("page_view", bool(e.date_field), f"{pg.view} view needs an entity with a date_field", p)
    covered = {pg.entity for pg in bp.pages}
    for e in bp.entities:
        add("entity_has_page", e.id in covered, f"entity {e.id} has no page", f"entities.{e.id}")

    for f in bp.features:
        add("features", f in FEATURES, f"unknown feature {f!r}", "features")
    for f in MANDATORY_FEATURES:
        add("features", f in bp.features, f"feature {f} is mandatory", "features")
    nav_items = [i for g in bp.nav for i in g.items]
    for i in nav_items:
        ok = (i.startswith("feature:") and i[8:] in bp.features) or i in pages
        add("nav", ok, f"nav item {i!r} is not a page or an enabled feature", "nav")
    for pid in pages:
        add("nav", pid in nav_items, f"page {pid} is not in the navigation", "nav")
    add("nav", len(nav_items) == len(set(nav_items)), "duplicate nav items", "nav")

    for i, w in enumerate(bp.home):
        p = f"home[{i}]"
        e = ents.get(w.entity)
        add("widget", e is not None, f"widget uses unknown entity {w.entity!r}", p)
        if not e:
            continue
        fields = {f.key: f for f in e.fields}
        if w.type == "sum":
            add("widget", w.field in fields and fields[w.field].type in NUMERIC, "sum widget needs a numeric field", p)
        if w.type == "today" or w.period != "all":
            add("widget", bool(e.date_field), "time-based widget needs an entity with a date_field", p)
        if w.type == "alerts":
            add("widget", any(f.safe_min is not None or f.safe_max is not None for f in e.fields), "alerts widget needs a field with a safe range", p)
        bad = [s for s in w.statuses if s not in {x.id for x in e.statuses}]
        add("widget", not bad, f"unknown statuses {bad}", p)

    for a in bp.automations:
        p = f"automations.{a.id}"
        e = ents.get(a.entity)
        add("automation", e is not None, f"automation on unknown entity {a.entity!r}", p)
        if not e:
            continue
        fields = {f.key: f for f in e.fields}
        if a.trigger == "status_changed":
            add("automation", a.to_status in {s.id for s in e.statuses}, f"unknown to_status {a.to_status!r}", p)
        if a.trigger == "out_of_range":
            add("automation", any(f.safe_min is not None or f.safe_max is not None for f in e.fields), "out_of_range needs a safe range", p)
        if a.action in ("sms_customer", "notify_owner"):
            add("automation", bool(a.template), "message actions need a template", p)
            for ph in PLACEHOLDER.findall(a.template or ""):
                add("automation", ph in BUILTIN_PLACEHOLDERS or ph in fields,
                    f"template uses unknown placeholder {ph!r}; use {sorted(fields)} or {sorted(BUILTIN_PLACEHOLDERS)}", p)
        if a.action == "sms_customer":
            add("automation", e.role == "customer" or bool(e.customer_field), "sms_customer needs a customer link", p)
            add("automation", a.requires_approval, "customer texts start off until the owner approves them", p)
        if a.action == "create_record":
            t = ents.get(a.target_entity or "")
            add("automation", t is not None, f"unknown target_entity {a.target_entity!r}", p)
            if t:
                tf = {f.key: f for f in t.fields}
                def source_ok(k: str, v: str) -> bool:
                    if v == "$id":         # the triggering record itself
                        return tf[k].type == "reference" and tf[k].ref_entity == e.id
                    if v == "$customer":   # the triggering record's customer
                        return tf[k].type == "reference" and tf[k].ref_entity == customer_id and (e.role == "customer" or bool(e.customer_field))
                    return v in fields and compatible(fields[v].type, tf[k].type)
                bad = [k for k, v in a.mapping.items() if k not in tf or not source_ok(k, v)]
                add("automation", not bad, f"bad mapping {bad}: mapping is target_field -> source_field with compatible types "
                    f"(a date field cannot take a reference, etc.); {t.id} fields are {sorted((k, f.type) for k, f in tf.items())}, "
                    f"{e.id} fields are {sorted((k, f.type) for k, f in fields.items())}", p)
                for k, v in a.defaults.items():
                    f = tf.get(k)
                    ok = f is not None and ((v == "today" and f.type in DATEISH) or coerce(f.type, v, f.choices)[1] is None)
                    add("automation", ok, f"default {k}={v!r} is not a valid value for the target field", p)
                missing = [f.key for f in t.fields if f.required and f.key not in a.mapping and f.key not in a.defaults]
                add("automation", not missing, f"creates a {t.label} without required fields {missing}; map each from a {e.id} field "
                    f"({sorted(fields)}) or give defaults (\"today\" for dates, a fixed value otherwise)", p)

    pa = bp.phone_agent
    ie = ents.get(pa.intake_entity)
    add("phone_agent", ie is not None and ie.role in ("work", "estimate", "customer"),
        "phone agent intake must be a work, estimate or customer entity", "phone_agent.intake_entity")
    if ie:
        cust = ents.get(customer_id or "")
        for c in pa.collects:
            ok = (c.startswith("customer.") and cust is not None and c[9:] in {f.key for f in cust.fields}) or c in {f.key for f in ie.fields}
            add("phone_agent", ok, f"phone agent collects unknown field {c!r}", "phone_agent.collects")
    if pa.greeting:
        add("security", not URL.search(pa.greeting), "greeting must not contain links", "phone_agent.greeting")
    for path, text in _strings(bp.model_dump(mode="json")):
        if UNSAFE.search(text):
            add("security", False, "unsafe content", path)
    for name, price in bp.prices.items():
        add("prices", price >= 0, "negative price", f"prices.{name}")

    for u in bp.unknowns:
        if is_blocking(u):
            add("unresolved", "REQUIRES_REVIEW", f"{u.field}: {u.reason}", f"unknowns.{u.field}")
        else:
            add("owner_question", "PASS", "", f"unknowns.{u.field}")

    statuses = {c.status for c in checks}
    status = "FAIL" if "FAIL" in statuses else "REQUIRES_REVIEW" if "REQUIRES_REVIEW" in statuses else \
        "UNKNOWN" if "UNKNOWN" in statuses else "PASS"
    return ValidationReport(status=status, checks=checks), bp


def catalog_text() -> str:
    """Stable instructions block for the OS designer (cached by the provider)."""
    return "\n".join([
        "OS BLUEPRINT RULES (schema os.1)",
        "Field types: text, long_text, number, decimal, money, boolean, date, time, datetime, choice, multi_choice, phone, email, address, url, reference, photo.",
        "Entity roles: customer (exactly one; must have a phone field), work (the scheduled work; needs date_field, customer_field, >=2 statuses), "
        "asset (things you service for a customer: pools, pets, equipment; needs customer_field), log (readings or entries; needs date_field), "
        "estimate, invoice (need customer_field and >=2 statuses), catalog (services and prices), other.",
        "customer_field must be a reference field whose ref_entity is the customer entity. Keys are snake_case.",
        f"Limits: {LIMITS}. Choice fields: 1-20 unique choices.",
        "Views: table (any), board (entity with statuses), calendar and log (entity with date_field). Every entity needs at least one page; every page must be in nav.",
        "Widgets: count, sum (numeric field), today (entity with date_field), alerts (entity with a safe_min/safe_max field), recent. period today|week|month|all needs a date_field unless all.",
        "Automations: trigger created | status_changed (to_status) | out_of_range; action sms_customer (needs a customer link; requires_approval true) | "
        "notify_owner | create_record (target_entity + mapping target_field -> source_field + defaults target_field -> fixed value or \"today\"; every required target field must be mapped or defaulted; a source may be \"$id\" (the triggering record, for a reference field pointing at it) or \"$customer\" (its customer)). Templates may use {{field_key}}, {{customer.name}}, {{business.name}}, {{status}}, {{date}}.",
        "Platform features (ids): " + "; ".join(f"{k} = {v}" for k, v in FEATURES.items()) + ". calls is mandatory. Nav items reference features as feature:<id>.",
        "Brand icons: " + ", ".join(ICONS) + ". Accents: " + ", ".join(ACCENTS) + ".",
        "Terms keys: customer, customers, staff_member, staff (the owner's words).",
        "Phone agent: intake_entity is a work, estimate or customer entity; collects lists intake field keys or customer.<key>.",
    ])
