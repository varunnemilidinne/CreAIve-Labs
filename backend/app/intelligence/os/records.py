"""Record validation, safe-range flags, automations and recurrence for OS
records. The same rules run in TypeScript (lib/os/records.ts) for the product
API; both are checked against backend/tests/fixtures/os_record_vectors.json."""
from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Any

from .blueprint import OSAutomation, OSBlueprint, OSEntity

EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
TIME = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
DATETIME = re.compile(r"^(\d{4}-\d{2}-\d{2})[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$")
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
REPEATS = ("none", "weekly", "biweekly", "monthly")
MAX_TEXT = {"text": 300, "long_text": 5000, "address": 300, "url": 500, "photo": 500}


def normalize_phone(v: str) -> str | None:
    digits = re.sub(r"\D", "", v)
    if len(digits) == 10:
        return "+1" + digits
    if len(digits) == 11 and digits.startswith("1"):
        return "+" + digits
    if 11 <= len(digits) <= 15 and v.strip().startswith("+"):
        return "+" + digits
    return None


def _num(v: Any) -> float | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str) and re.fullmatch(r"-?\d+(\.\d+)?", v.strip()):
        return float(v.strip())
    return None


def _valid_date(s: str) -> bool:
    try:
        date.fromisoformat(s)
        return True
    except ValueError:
        return False


def coerce(ftype: str, v: Any, choices: list[str] | None) -> tuple[Any, str | None]:
    """-> (clean value, error)."""
    if ftype in ("text", "long_text", "address"):
        if not isinstance(v, str):
            return None, "must be text"
        s = v.strip()
        return (s, None) if len(s) <= MAX_TEXT[ftype] else (None, f"longer than {MAX_TEXT[ftype]} characters")
    if ftype == "number":
        n = _num(v)
        return (int(n), None) if n is not None and n == int(n) else (None, "must be a whole number")
    if ftype in ("decimal", "money"):
        n = _num(v)
        if n is None:
            return None, "must be a number"
        return (round(n, 2) if ftype == "money" else n), None
    if ftype == "boolean":
        return (v, None) if isinstance(v, bool) else (None, "must be true or false")
    if ftype == "date":
        return (v, None) if isinstance(v, str) and DATE.match(v) and _valid_date(v) else (None, "must be a date (YYYY-MM-DD)")
    if ftype == "time":
        return (v, None) if isinstance(v, str) and TIME.match(v) else (None, "must be a time (HH:MM)")
    if ftype == "datetime":
        m = DATETIME.match(v) if isinstance(v, str) else None
        return (v, None) if m and _valid_date(m.group(1)) else (None, "must be a date and time")
    if ftype == "choice":
        return (v, None) if v in (choices or []) else (None, f"must be one of {choices}")
    if ftype == "multi_choice":
        ok = isinstance(v, list) and all(x in (choices or []) for x in v)
        return (list(dict.fromkeys(v)), None) if ok else (None, f"must be a list of {choices}")
    if ftype == "phone":
        p = normalize_phone(v) if isinstance(v, str) else None
        return (p, None) if p else (None, "must be a phone number")
    if ftype == "email":
        return (v.strip().lower(), None) if isinstance(v, str) and EMAIL.match(v.strip()) else (None, "must be an email address")
    if ftype == "url":
        return (v.strip(), None) if isinstance(v, str) and re.match(r"^https?://", v.strip()) and len(v) <= 500 else (None, "must be a web address")
    if ftype == "reference":
        return (v, None) if isinstance(v, str) and UUID.match(v) else (None, "must be a record id")
    if ftype == "photo":
        return (v, None) if isinstance(v, str) and re.match(r"^[a-z0-9-]+/[\w./-]+$", v) and len(v) <= 500 else (None, "must be an uploaded file")
    return None, f"unknown type {ftype}"


def validate_record(entity: OSEntity, data: dict, *, partial: bool = False) -> tuple[dict, dict[str, str]]:
    """-> (clean data, errors by field). Unknown keys are errors; empty values clear a field."""
    fields = {f.key: f for f in entity.fields}
    clean: dict[str, Any] = {}
    errors: dict[str, str] = {}
    for k, v in data.items():
        f = fields.get(k)
        if not f:
            errors[k] = "unknown field"
            continue
        if v is None or v == "" or v == []:
            if f.required:
                errors[k] = "is required"
            else:
                clean[k] = None
            continue
        val, err = coerce(f.type, v, f.choices)
        if err:
            errors[k] = err
        else:
            clean[k] = val
    if not partial:
        for f in entity.fields:
            if f.required and clean.get(f.key) in (None, "", []) and f.key not in errors:
                errors[f.key] = "is required"
    return clean, errors


def validate_status(entity: OSEntity, status: str | None) -> tuple[str | None, str | None]:
    if not entity.statuses:
        return None, None if status in (None, "") else "this record type has no statuses"
    if status in (None, ""):
        return entity.statuses[0].id, None
    return (status, None) if status in {s.id for s in entity.statuses} else (None, "unknown status")


def out_of_range(entity: OSEntity, data: dict) -> list[dict]:
    flags = []
    for f in entity.fields:
        v = data.get(f.key)
        if isinstance(v, (int, float)) and not isinstance(v, bool):
            low = f.safe_min is not None and v < f.safe_min
            high = f.safe_max is not None and v > f.safe_max
            if low or high:
                flags.append({"field": f.key, "label": f.label, "value": v, "min": f.safe_min, "max": f.safe_max,
                              "direction": "low" if low else "high"})
    return flags


def render_template(template: str, data: dict, extras: dict[str, str]) -> str:
    def sub(m: re.Match) -> str:
        k = m.group(1)
        v = extras.get(k) if k in extras else data.get(k)
        if v is None:
            return ""
        if isinstance(v, list):
            return ", ".join(str(x) for x in v)
        if isinstance(v, float) and v == int(v):
            v = int(v)
        return str(v)
    return re.sub(r"\{\{\s*([a-z0-9_.]+)\s*\}\}", sub, template).strip()


def triggered(bp: OSBlueprint, entity_id: str, before: dict | None, after: dict, before_status: str | None,
              after_status: str | None, before_flags: list[dict], after_flags: list[dict]) -> list[OSAutomation]:
    """Which automations fire for this write (created / status change / new out-of-range flag)."""
    out = []
    new_flags = {f["field"] for f in after_flags} - {f["field"] for f in before_flags}
    for a in bp.automations:
        if a.entity != entity_id:
            continue
        if a.trigger == "created" and before is None:
            out.append(a)
        elif a.trigger == "status_changed" and after_status == a.to_status and before_status != a.to_status and before is not None:
            out.append(a)
        elif a.trigger == "status_changed" and before is None and after_status == a.to_status:
            out.append(a)
        elif a.trigger == "out_of_range" and new_flags:
            out.append(a)
    return out


def map_record(a: OSAutomation, data: dict, today: str, record_id: str | None = None, customer_id: str | None = None) -> dict:
    out = {t: ("" if v is None else v) for t, v in a.defaults.items()}
    out = {t: (today if v == "today" else v) for t, v in out.items()}
    special = {"$id": record_id, "$customer": customer_id}
    for t, s in a.mapping.items():
        v = special[s] if s in special else data.get(s)
        if v is not None:
            out[t] = v
    return out


def convert_for(target: OSEntity, data: dict) -> dict:
    """Fit copied values to the target field types (the compiler only allows compatible pairs)."""
    types = {f.key: f.type for f in target.fields}
    out = {}
    for k, v in data.items():
        t = types.get(k)
        if t == "date" and isinstance(v, str) and len(v) > 10:
            v = v[:10]
        elif t in ("text", "long_text", "address") and not isinstance(v, str):
            v = str(int(v) if isinstance(v, float) and v == int(v) else v)
        out[k] = v
    return out


def next_occurrence(day: str, repeat: str) -> str | None:
    """Next date for a recurring record; monthly keeps the day of month (clamped);
    a datetime keeps its time of day."""
    if repeat not in ("weekly", "biweekly", "monthly"):
        return None
    d, rest = date.fromisoformat(day[:10]), day[10:]
    if repeat == "weekly":
        return (d + timedelta(days=7)).isoformat() + rest
    if repeat == "biweekly":
        return (d + timedelta(days=14)).isoformat() + rest
    y, m = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
    for dd in (d.day, 30, 29, 28):
        try:
            return date(y, m, dd).isoformat() + rest
        except ValueError:
            continue
    return None
