"""Deterministic merger and error router (code, not a model).

Merges the specialists' structured proposals onto the domain model, resolves ids,
adds platform features to navigation, deduplicates, and records which agent
authored every part so validation errors go back to the agent that owns them."""
from __future__ import annotations

import re

from ..agents.planner import Intake
from ..validation.dsl import Check
from .agents import ComplianceOut, DomainModel, GrowthOut, IntakeOut, OperationsOut, UIOut
from .blueprint import FEATURES, MANDATORY_FEATURES
from .compiler import LIMITS

Owner = str  # "modeler" | "operations" | "ui" | "growth" | "compliance"
DEFAULT_FEATURES = ("calls", "marketing", "sms", "reviews", "analytics", "brain", "expenses", "staff")


def snake(s: str) -> str:
    return re.sub(r"_+", "_", re.sub(r"[^a-z0-9]+", "_", s.lower())).strip("_")[:40] or "x"


def norm_q(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


class Merged:
    def __init__(self, blueprint: dict, authors: dict[str, Owner], fixes: list[str]):
        self.blueprint = blueprint
        self.authors = authors      # automation id -> agent
        self.fixes = fixes          # deterministic repairs made by the merger (reported, not errors)


def _resolve(ids: dict[str, str], value: str | None) -> str | None:
    """Map an entity/page reference written as id, label or plural onto the real id."""
    if value is None:
        return None
    return ids.get(norm_q(value), value)


def merge(intake: Intake, norm: IntakeOut, dm: DomainModel, ops: OperationsOut, ui: UIOut, gr: GrowthOut, comp: ComplianceOut) -> Merged:
    fixes: list[str] = []
    entities = [e.model_copy(deep=True) for e in dm.entities]
    ent_ids: dict[str, str] = {}
    for e in entities:
        for k in (e.id, e.label, e.plural):
            ent_ids.setdefault(norm_q(k), e.id)
    by_id = {e.id: e for e in entities}

    # operations: recurrence
    for rid in ops.recurring:
        e = by_id.get(_resolve(ent_ids, rid) or "")
        if e and not e.recurring:
            if e.role == "work" and e.date_field and any(s.done for s in e.statuses):
                e.recurring = True
            else:
                fixes.append(f"ignored recurrence on {e.id}: only scheduled work with a date and a finished status can repeat")
    for e in entities:   # recurrence set by the modeler on something that cannot repeat
        if e.recurring and not (e.role == "work" and e.date_field and any(s.done for s in e.statuses)):
            e.recurring = False
            fixes.append(f"cleared recurrence on {e.id}: only scheduled work with a date and a finished status can repeat")
    # compliance: sensitive fields
    for ref in comp.sensitive_fields:
        ent, _, key = ref.partition(".")
        e = by_id.get(_resolve(ent_ids, ent) or "")
        f = next((f for f in (e.fields if e else []) if f.key == key), None)
        if f:
            f.sensitive = True
            f.in_list = False
    # reference fields written as labels
    for e in entities:
        for f in e.fields:
            if f.type == "reference" and f.ref_entity:
                f.ref_entity = _resolve(ent_ids, f.ref_entity)

    pages = []
    page_ids: set[str] = set()
    for p in ui.pages:
        p = p.model_copy()
        p.entity = _resolve(ent_ids, p.entity) or p.entity
        p.id = snake(p.id)
        if p.id in page_ids:
            fixes.append(f"dropped duplicate page {p.id}")
            continue
        page_ids.add(p.id)
        pages.append(p)
    page_lookup = {norm_q(p.id): p.id for p in pages} | {norm_q(p.label): p.id for p in pages}

    automations, authors, seen = [], {}, set()
    for owner, items in (("operations", ops.automations), ("growth", gr.automations)):
        for a in items:
            a = a.model_copy()
            a.entity = _resolve(ent_ids, a.entity) or a.entity
            if a.target_entity:
                a.target_entity = _resolve(ent_ids, a.target_entity)
            if owner == "operations" and a.action == "sms_customer":
                fixes.append(f"customer text {a.id} from operations kept (growth owns customer texts)")
            if a.action == "sms_customer" and not a.requires_approval:
                a.requires_approval = True
                fixes.append(f"{a.id}: customer texts always start off until the owner approves")
            base, n = snake(a.id), 2
            a.id = base
            while a.id in seen:
                a.id, n = f"{base}_{n}", n + 1
            seen.add(a.id)
            authors[a.id] = owner
            automations.append(a)
    if len(automations) > LIMITS["automations"]:   # two agents propose automations; operations' are kept first
        fixes.append(f"kept {LIMITS['automations']} of {len(automations)} automations: dropped {[a.id for a in automations[LIMITS['automations']:]]}")
        automations = automations[:LIMITS["automations"]]
    chosen = [f.strip().lower() for f in gr.features] or list(DEFAULT_FEATURES)
    if not gr.features:
        fixes.append(f"growth chose no features; using the default set {DEFAULT_FEATURES}")
    features = [f for f in dict.fromkeys(list(MANDATORY_FEATURES) + chosen) if f]
    unknown_features = [f for f in features if f not in FEATURES]
    features = [f for f in features if f in FEATURES]
    if unknown_features:
        fixes.append(f"dropped unknown features {unknown_features}")

    # navigation: UI's page groups + every page placed + features added by rule
    nav, placed = [], set()
    for g in ui.nav:
        items = []
        for i in g.items:
            pid = page_lookup.get(norm_q(i))
            if pid and pid not in placed:
                items.append(pid)
                placed.add(pid)
        if items:
            nav.append({"label": g.label[:24], "items": items})
    missing = [p.id for p in pages if p.id not in placed]
    if missing:
        if nav:
            nav[0]["items"] += missing
        else:
            nav.append({"label": "Work", "items": missing})
        fixes.append(f"placed pages missing from navigation: {missing}")

    def group_with(role: str) -> dict | None:
        for g in nav:
            for pid in g["items"]:
                p = next((x for x in pages if x.id == pid), None)
                if p and by_id.get(p.entity) and by_id[p.entity].role == role:
                    return g
        return None
    growth_items = []
    for f in features:
        target = group_with("customer") if f == "staff" else group_with("invoice") or group_with("estimate") if f == "expenses" else None
        if target is not None:
            target["items"].append(f"feature:{f}")
        else:
            growth_items.append(f"feature:{f}")
    if growth_items:
        if len(nav) >= 6:
            nav[-1]["items"] += growth_items
        else:
            nav.append({"label": "Growth", "items": growth_items})

    # phone agent
    pa = ops.phone_agent.model_copy()
    pa.intake_entity = _resolve(ent_ids, pa.intake_entity) or pa.intake_entity
    pa.never = list(dict.fromkeys(["quote exact prices"] + pa.never + comp.phone_never))[:12]

    unknowns = owner_questions(dm.unknowns + comp.unknowns, intake.answers, fixes)

    terms = {k: v for k, v in dm.terms.items() if k in ("customer", "customers", "staff_member", "staff")}
    brand = ui.brand.model_copy()
    brand.name = intake.business_name[:60]
    explanations = {**dm.explanations, **ops.explanations, **ui.explanations, **{f: r for f, r in gr.reasons.items() if f in features}}
    evidence = sorted({i for r in norm.requirements for i in r.evidence_ids})

    bp = {
        "schema_version": "os.1", "trade": dm.trade, "trade_label": dm.trade_label, "brand": brand.model_dump(), "terms": terms,
        "entities": [e.model_dump() for e in entities], "pages": [p.model_dump() for p in pages], "nav": nav,
        "home": [_home(w, ent_ids) for w in ui.home][:LIMITS["home"]], "automations": [a.model_dump() for a in automations], "features": features,
        "phone_agent": pa.model_dump(), "services": list(dict.fromkeys(norm.services + ops.services))[:40],
        "prices": dict(intake.owner_prices), "hours": intake.hours, "timezone": intake.timezone,
        "unknowns": [u.model_dump() for u in unknowns], "explanations": explanations, "evidence_ids": evidence,
    }
    return Merged(bp, authors, fixes)


def _home(w, ent_ids) -> dict:
    d = w.model_dump()
    d["entity"] = _resolve(ent_ids, d["entity"]) or d["entity"]
    return d


def route_errors(failures: list[Check], authors: dict[str, Owner]) -> dict[Owner, list[str]]:
    """Validation failure -> the agent that owns that part of the blueprint."""
    out: dict[Owner, list[str]] = {}
    for c in failures:
        if c.status != "FAIL":
            continue
        path = c.path or c.name
        agent: Owner
        m = re.match(r"automations[.\[]([a-z0-9_]+)", path)
        if m and m.group(1) in authors:
            agent = authors[m.group(1)]
        elif path.startswith("automations"):
            agent = "operations"
        elif path.endswith(".recurring") or path.startswith("phone_agent"):
            agent = "operations"
        elif path.startswith(("pages", "nav", "home", "brand")):
            agent = "ui"
        elif path.startswith("features"):
            agent = "growth"
        elif path.startswith("unknowns"):
            agent = "compliance"
        else:
            agent = "modeler"   # entities, terms, trade, types
        out.setdefault(agent, []).append(f"{path}: {c.message}")
    return out


def prune_optional(bp: dict, report) -> tuple[dict, list[str]]:
    """Drop automations and home widgets that still fail validation after the repair rounds.
    Core parts (record types, pages, navigation, phone intake) are never dropped."""
    bad_auto, bad_home = set(), set()
    for c in report.failures:
        if c.status != "FAIL" or not c.path:
            continue
        m = re.match(r"automations[.\[]([a-z0-9_]+)", c.path)
        if m:
            bad_auto.add(m.group(1))
        m = re.match(r"home\[(\d+)\]", c.path)
        if m:
            bad_home.add(int(m.group(1)))
    if not bad_auto and not bad_home:
        return bp, []
    out = dict(bp)
    out["automations"] = [a for a in bp["automations"] if a["id"] not in bad_auto]
    out["home"] = [w for i, w in enumerate(bp["home"]) if i not in bad_home]
    return out, sorted(f"automation {a}" for a in bad_auto) + sorted(f"home widget {i}" for i in bad_home)


COMPLIANCE = re.compile(r"\b(licen\w*|permits?|insur\w*|certif\w*|registrations?|tax(es)?|bond(ed|ing)?|ein|legal|laws?|regulat\w*|disclaim\w*|compliance)\b", re.I)
MAX_QUESTIONS = 5
STOP = {"the", "a", "of", "for", "and", "or", "to", "is", "not", "no", "by", "owner", "provided", "confirm", "whether"}


def _tokens(u) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", (u.field + " " + u.reason[:120]).lower().replace("_", " ")) if t not in STOP and len(t) > 2}


def _key_tokens(text: str) -> set[str]:
    return {t for t in re.findall(r"[a-z0-9]+", text.lower().replace("_", " ")) if t not in STOP and len(t) > 2}


def _similar(a: set[str], b: set[str], threshold: float = 0.5) -> bool:
    return bool(a and b) and (len(a & b) / len(a | b) >= threshold or a <= b or b <= a)


def owner_questions(items, answers: dict[str, str], fixes: list[str]):
    """What the owner is actually asked: one licenses-and-insurance checklist, duplicates removed,
    at most MAX_QUESTIONS with blocking ones first. Answered questions are never asked again."""
    from ..validation.compiler import is_blocking
    answered_keys = {norm_q(k) for k in answers}
    answered_text = " ".join(answers).lower() + " " + " ".join(answers.values()).lower()
    answered_tok = [_key_tokens(k) for k in answers]
    clean, seen = [], set()
    for u in items:
        u = u.model_copy()
        u.field = snake(re.sub(r"\(.*?\)", "", u.field.split(".")[-1]) or u.field)
        kt = _key_tokens(u.field)
        if norm_q(u.field) in answered_keys or norm_q(u.field) in seen or any(_similar(kt, a) for a in answered_tok):
            continue   # answered already (under this or a similar name), or an exact duplicate
        seen.add(norm_q(u.field))
        clean.append(u)
    comp = [u for u in clean if COMPLIANCE.search(u.field.replace("_", " "))]
    rest = [u for u in clean if u not in comp]
    out = []
    if comp and "licenses_and_insurance" not in answered_keys and "license" not in answered_text:
        names = list(dict.fromkeys(u.field.replace("_", " ") for u in comp))
        first = comp[0].model_copy()
        first.field = "licenses_and_insurance"
        first.reason = ("Please confirm which of these you hold (or say which do not apply): " + "; ".join(names))[:1000]
        first.required_action = "OWNER_CONFIRMATION"
        first.evidence_ids = sorted({i for u in comp for i in u.evidence_ids})[:20]
        out.append(first)
    kept: list = []
    for u in sorted(rest, key=lambda x: not is_blocking(x)):
        t = _tokens(u)
        if any(_similar(t, _tokens(k)) or _similar(_key_tokens(u.field), _key_tokens(k.field), 0.5) for k in kept):
            continue   # near-duplicate of a question already asked
        kept.append(u)
    out += kept
    if len(out) > MAX_QUESTIONS:
        fixes.append(f"deferred {len(out) - MAX_QUESTIONS} lower-priority owner questions: {[u.field for u in out[MAX_QUESTIONS:]]}")
        out = out[:MAX_QUESTIONS]
    return out
