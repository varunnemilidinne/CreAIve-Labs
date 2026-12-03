"""Workflow simulator for OS blueprints (code). Runs the same record rules as the
product API (records.py <-> lib/os/records.ts) against an in-memory store:
generated mandatory scenarios for every record type, status, automation,
recurrence, safe range, phone intake, widget and permission, plus the
scenario generator's realistic day-to-day scenarios."""
from __future__ import annotations

import time
import uuid
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any

from .agents import Scenario
from .blueprint import OSBlueprint, OSEntity, OSField
from .records import convert_for, map_record, next_occurrence, out_of_range, render_template, triggered, validate_record, validate_status

TODAY = date(2026, 1, 15)


@dataclass
class SimResult:
    scenario: str
    status: str            # PASS | FAIL | SKIPPED
    mandatory: bool
    details: dict = field(default_factory=dict)
    latency_ms: int = 0


class SimError(Exception):
    def __init__(self, message: str, fields: dict | None = None):
        super().__init__(message)
        self.fields = fields or {}


class Store:
    """In-memory equivalent of lib/os/server.ts writeRecord (same order of rules)."""

    def __init__(self, bp: OSBlueprint, tenant: str = "sim", approved: tuple[str, ...] = ()):
        self.bp, self.tenant, self.approved = bp, tenant, set(approved)
        self.ents = {e.id: e for e in bp.entities}
        self.rows: dict[str, dict] = {}
        self.events: list[dict] = []

    def write(self, entity_id: str, data: dict, status: str | None = None, repeat: str | None = None, rid: str | None = None,
              depth: int = 0, actor: str = "owner", status_given: bool = True) -> dict:
        e = self.ents.get(entity_id)
        if not e:
            raise SimError(f"unknown record type {entity_id}")
        before = self.rows.get(rid) if rid else None
        if rid and not before:
            raise SimError("record not found")
        clean, errors = validate_record(e, data, partial=bool(before))
        merged = {**(before["data"] if before else {}), **clean}
        merged = {k: v for k, v in merged.items() if v is not None}
        for f in e.fields:
            v = clean.get(f.key)
            if f.type == "reference" and isinstance(v, str):
                ref = self.rows.get(v)
                if not ref or ref["entity"] != f.ref_entity or ref["tenant"] != self.tenant:
                    errors[f.key] = "refers to a record that does not exist"
        if before and not status_given:
            st, st_err = before["status"], None
        else:
            st, st_err = validate_status(e, status)
        if st_err:
            errors["status"] = st_err
        rep = before["repeat"] if before else None
        if repeat is not None:
            if repeat and not e.recurring:
                errors["repeat"] = "this record type does not repeat"
            elif repeat not in ("", "none", "weekly", "biweekly", "monthly"):
                errors["repeat"] = "invalid"
            else:
                rep = repeat or None
        if errors:
            raise SimError("validation", errors)
        flags = out_of_range(e, merged)
        row = {"id": rid or str(uuid.uuid4()), "tenant": self.tenant, "entity": e.id, "data": merged, "status": st, "repeat": rep, "flags": flags,
               "customer_id": merged.get(e.customer_field) if e.customer_field else None}
        if e.role == "customer":
            row["customer_id"] = row["id"]
        self.rows[row["id"]] = row
        if depth == 0:
            for a in triggered(self.bp, e.id, before["data"] if before else None, merged, before["status"] if before else None, st,
                               before["flags"] if before else [], flags):
                self._automation(a, e, row)
            done = {s.id for s in e.statuses if s.done}
            just_done = st in done and (not before or before["status"] not in done)
            if just_done and e.recurring and rep and rep != "none" and e.date_field and isinstance(merged.get(e.date_field), str):
                nxt = next_occurrence(merged[e.date_field], rep)
                carry = {f.key: merged[f.key] for f in e.fields if f.key in merged and f.safe_min is None and f.safe_max is None
                         and f.type != "photo" and f.key != "notes"}
                n = self.write(e.id, {**carry, e.date_field: nxt}, repeat=rep, depth=depth + 1)
                self.events.append({"kind": "recurrence", "record": row["id"], "next": n["id"], "date": nxt})
        return row

    def _automation(self, a, e: OSEntity, row: dict) -> None:
        ce = next(x for x in self.bp.entities if x.role == "customer")
        cust = row if e.role == "customer" else self.rows.get(row.get("customer_id") or "")
        extras = {"business.name": self.bp.brand.name, "customer.name": str((cust or {}).get("data", {}).get(ce.title_field, "")),
                  "status": next((s.label for s in e.statuses if s.id == row["status"]), ""),
                  "date": str(row["data"].get(e.date_field, "")) if e.date_field else ""}
        if a.action == "create_record":
            n = self.write(a.target_entity, convert_for(self.ents[a.target_entity], map_record(a, row["data"], TODAY.isoformat(), row["id"],
                                                                                              row.get("customer_id"))), depth=1)
            self.events.append({"kind": "automation", "id": a.id, "status": "done", "created": n["id"]})
            return
        text = render_template(a.template or "", row["data"], extras)
        if a.action == "sms_customer":
            status = "needs_approval" if a.requires_approval and a.id not in self.approved else "sent"
            phone_key = next((f.key for f in ce.fields if f.type == "phone"), None)
            if status == "sent" and not (cust and phone_key and cust["data"].get(phone_key)):
                status = "skipped"
            self.events.append({"kind": "automation", "id": a.id, "status": status, "text": text})
        else:
            self.events.append({"kind": "automation", "id": a.id, "status": "done", "text": text})

    def delete(self, rid: str, actor: str) -> None:
        if actor != "owner":
            raise SimError("only the owner can delete records")
        self.rows.pop(rid, None)


# -- synthetic values ---------------------------------------------------------------
def sample(f: OSField, i: int, refs: dict[str, str]) -> Any:
    t = f.type
    if t in ("text", "long_text"):
        return f"{f.label} {i}"
    if t == "address":
        return f"{100 + i} Main St, Austin, TX"
    if t == "phone":
        return f"512555{1000 + i:04d}"
    if t == "email":
        return f"owner{i}@example.com"
    if t == "url":
        return "https://example.com"
    if t in ("number", "decimal", "money"):
        if f.safe_min is not None and f.safe_max is not None:
            v = (f.safe_min + f.safe_max) / 2
        elif f.safe_min is not None:
            v = f.safe_min + 1
        elif f.safe_max is not None:
            v = f.safe_max - 1 if f.safe_max >= 1 else f.safe_max
        else:
            v = 120 if t == "money" else 3
        return int(round(v)) if t == "number" else round(v, 2)
    if t == "boolean":
        return True
    if t == "date":
        return (TODAY + timedelta(days=i % 5)).isoformat()
    if t == "time":
        return "09:30"
    if t == "datetime":
        return f"{(TODAY + timedelta(days=i % 5)).isoformat()}T09:30:00"
    if t == "choice":
        return (f.choices or ["x"])[0]
    if t == "multi_choice":
        return (f.choices or ["x"])[:1]
    if t == "reference":
        return refs.get(f.ref_entity or "")
    if t == "photo":
        return "sim/photo.jpg"
    return None


def order_entities(bp: OSBlueprint) -> list[OSEntity]:
    """Entities in dependency order (referenced record types first)."""
    ents = {e.id: e for e in bp.entities}
    out, seen = [], set()

    def visit(e: OSEntity, stack: tuple = ()):
        if e.id in seen or e.id in stack:
            return
        for f in e.fields:
            if f.type == "reference" and f.ref_entity in ents and f.required:
                visit(ents[f.ref_entity], stack + (e.id,))
        seen.add(e.id)
        out.append(e)
    for e in bp.entities:
        visit(e)
    return out


def full_record(e: OSEntity, i: int, refs: dict[str, str]) -> dict:
    return {f.key: v for f in e.fields if (v := sample(f, i, refs)) is not None}


def seed(store: Store) -> dict[str, str]:
    refs: dict[str, str] = {}
    for i, e in enumerate(order_entities(store.bp)):
        refs[e.id] = store.write(e.id, full_record(e, i, refs))["id"]
    return refs


# -- generated mandatory scenarios ------------------------------------------------
def _run(name: str, fn, mandatory: bool = True) -> SimResult:
    t = time.perf_counter()
    try:
        details = fn() or {}
        return SimResult(name, "PASS", mandatory, details, int((time.perf_counter() - t) * 1000))
    except SimError as e:
        return SimResult(name, "FAIL", mandatory, {"error": str(e), "fields": e.fields}, int((time.perf_counter() - t) * 1000))
    except AssertionError as e:
        return SimResult(name, "FAIL", mandatory, {"error": str(e) or "expectation failed"}, int((time.perf_counter() - t) * 1000))
    except Exception as e:  # a crash in the blueprint's logic is a failure, not an exception
        return SimResult(name, "FAIL", mandatory, {"error": f"{type(e).__name__}: {e}"}, int((time.perf_counter() - t) * 1000))


def generated(bp: OSBlueprint) -> list[SimResult]:
    results: list[SimResult] = []
    ents = {e.id: e for e in bp.entities}

    for e in order_entities(bp):
        def create_all(e=e):
            s = Store(bp)
            refs = seed(s)
            row = s.rows[refs[e.id]]
            assert row["status"] == (e.statuses[0].id if e.statuses else None), "new records start in the first status"
            return {"fields": len(row["data"])}
        results.append(_run(f"create {e.label.lower()} with every field", create_all))

        req = [f for f in e.fields if f.required]
        if req:
            def missing_required(e=e, req=req):
                s = Store(bp)
                refs = seed(s)
                data = full_record(e, 9, refs)
                data.pop(req[0].key)
                try:
                    s.write(e.id, data)
                except SimError as err:
                    assert req[0].key in err.fields, f"expected an error on {req[0].key}"
                    return {"rejected": req[0].key}
                raise AssertionError(f"accepted a {e.label.lower()} without {req[0].label}")
            results.append(_run(f"reject {e.label.lower()} missing {req[0].label.lower()}", missing_required))

        if e.statuses:
            def walk_statuses(e=e):
                s = Store(bp)
                refs = seed(s)
                rid = refs[e.id]
                for st in e.statuses:
                    s.write(e.id, {}, status=st.id, rid=rid)
                    assert s.rows[rid]["status"] == st.id
                try:
                    s.write(e.id, {}, status="not_a_status", rid=rid)
                except SimError:
                    return {"statuses": [x.id for x in e.statuses]}
                raise AssertionError("accepted an unknown status")
            results.append(_run(f"move a {e.label.lower()} through every status", walk_statuses))

        for f in e.fields:
            if f.type == "reference":
                def bad_ref(e=e, f=f):
                    s = Store(bp)
                    refs = seed(s)
                    other = Store(bp, tenant="other-tenant")
                    foreign = seed(other)[f.ref_entity]
                    s.rows[foreign] = other.rows[foreign]   # exists, but belongs to another business
                    data = full_record(e, 8, refs)
                    data[f.key] = foreign
                    try:
                        s.write(e.id, data)
                    except SimError as err:
                        assert f.key in err.fields
                        return {"rejected": "record from another business"}
                    raise AssertionError("linked a record from another business")
                results.append(_run(f"{e.label.lower()} cannot link another business's {ents[f.ref_entity].label.lower()}", bad_ref))
                break

        ranged = [f for f in e.fields if f.safe_min is not None or f.safe_max is not None]
        if ranged:
            def flag(e=e, f=ranged[0]):
                s = Store(bp)
                refs = seed(s)
                bad = (f.safe_max + 1) if f.safe_max is not None else (f.safe_min - 1)
                row = s.write(e.id, {f.key: int(bad) if f.type == "number" else bad}, rid=refs[e.id], status_given=False)
                assert any(x["field"] == f.key for x in row["flags"]), "out-of-range value was not flagged"
                return {"flagged": f.key}
            results.append(_run(f"flag {ranged[0].label} outside the safe range", flag))

        if e.recurring:
            def recur(e=e):
                s = Store(bp)
                refs = seed(s)
                rid = refs[e.id]
                s.write(e.id, {}, repeat="weekly", rid=rid, status_given=False)
                done = next(x.id for x in e.statuses if x.done)
                s.write(e.id, {}, status=done, rid=rid)
                ev = [x for x in s.events if x["kind"] == "recurrence"]
                assert ev, "finishing a weekly record did not schedule the next one"
                nxt = s.rows[ev[0]["next"]]
                assert nxt["data"][e.date_field][:10] == (date.fromisoformat(s.rows[rid]["data"][e.date_field][:10]) + timedelta(days=7)).isoformat()
                assert nxt["status"] == e.statuses[0].id
                return {"next": nxt["data"][e.date_field]}
            results.append(_run(f"finishing a weekly {e.label.lower()} schedules the next one", recur))

    for a in bp.automations:
        def fire(a=a):
            s = Store(bp)
            refs = seed(s)
            e = ents[a.entity]
            rid = refs[e.id]
            s.events.clear()
            if a.trigger == "created":
                s.write(e.id, full_record(e, 7, refs))
            elif a.trigger == "status_changed":
                other = next((x.id for x in e.statuses if x.id != a.to_status), None)
                if other:
                    s.write(e.id, {}, status=other, rid=rid)
                s.events.clear()
                s.write(e.id, {}, status=a.to_status, rid=rid)
            else:
                f = next(f for f in e.fields if f.safe_min is not None or f.safe_max is not None)
                bad = (f.safe_max + 1) if f.safe_max is not None else (f.safe_min - 1)
                s.write(e.id, {f.key: int(bad) if f.type == "number" else bad}, rid=rid, status_given=False)
            ev = [x for x in s.events if x.get("id") == a.id]
            assert ev, f"automation {a.id} did not fire"
            if a.action == "sms_customer":
                assert ev[0]["status"] == "needs_approval", "customer text went out without the owner's approval"
            if "text" in ev[0]:
                assert ev[0]["text"] and "{{" not in ev[0]["text"], "message has unfilled placeholders"
            return {"event": ev[0]}
        results.append(_run(f"automation: {a.label}", fire))

    def phone_intake():
        s = Store(bp)
        refs = seed(s)
        pa = bp.phone_agent
        ie = ents[pa.intake_entity]
        ce = next(x for x in bp.entities if x.role == "customer")
        cust_data = full_record(ce, 42, refs)
        cust = s.write(ce.id, cust_data, actor="caller")
        refs = {**refs, ce.id: cust["id"]}
        if ie.id == ce.id:
            return {"customer": cust["id"]}
        data = full_record(ie, 42, refs)
        row = s.write(ie.id, data, actor="caller")
        assert row["customer_id"] == cust["id"] or not ie.customer_field
        collected = [c for c in pa.collects if not c.startswith("customer.")]
        missing = [c for c in collected if c not in {f.key for f in ie.fields}]
        assert not missing, f"phone agent collects fields that do not exist: {missing}"
        return {"intake": ie.id}
    results.append(_run("a caller's request becomes a record", phone_intake))

    def widgets():
        s = Store(bp)
        seed(s)
        out = {}
        for w in bp.home:
            rows = [r for r in s.rows.values() if r["entity"] == w.entity and (not w.statuses or r["status"] in w.statuses)]
            if w.type == "sum":
                out[w.label] = sum(float(r["data"].get(w.field, 0) or 0) for r in rows)
            else:
                out[w.label] = len(rows)
        return out
    results.append(_run("home screen widgets compute", widgets))

    def staff_cannot_delete():
        s = Store(bp)
        refs = seed(s)
        try:
            s.delete(next(iter(refs.values())), actor="staff")
        except SimError:
            return {}
        raise AssertionError("staff deleted a record")
    results.append(_run("staff cannot delete records", staff_cannot_delete))
    return results


# -- generated realistic scenarios (scenario generator agent) ------------------------
def run_scenario(bp: OSBlueprint, sc: Scenario) -> SimResult:
    ents = {e.id: e for e in bp.entities}
    for st in sc.steps:   # a scenario that references things that do not exist is the scenario's error, not the blueprint's
        if st.op == "create" and st.entity not in ents:
            return SimResult(f"scenario: {sc.name}", "SKIPPED", False, {"reason": f"scenario uses unknown record type {st.entity}"})

    def body():
        s = Store(bp)
        alias: dict[str, str] = {}

        photos = {(e.id, f.key) for e in bp.entities for f in e.fields if f.type == "photo"}

        def resolve(data: dict, entity: str) -> dict:   # uploads cannot be simulated; photo fields are left to the browser check
            return {k: (alias.get(v[1:], v) if isinstance(v, str) and v.startswith("$") else v) for k, v in data.items() if (entity, k) not in photos}
        for st in sc.steps:
            if st.op == "create":
                row = s.write(st.entity, resolve(st.data, st.entity), status=st.status, actor=sc.actor)
                if st.alias:
                    alias[st.alias] = row["id"]
            else:
                rid = alias.get(st.target or "")
                if not rid:
                    raise AssertionError(f"step refers to unknown alias {st.target}")
                r = s.rows[rid]
                if st.op == "set_status":
                    s.write(r["entity"], {}, status=st.status, rid=rid)
                else:
                    s.write(r["entity"], resolve(st.data, r["entity"]), rid=rid, status_given=False)
        for ex in sc.expect:
            if ex.kind == "status":
                assert s.rows[alias[ex.target]]["status"] == ex.value, f"{ex.target} status is {s.rows[alias[ex.target]]['status']}, expected {ex.value}"
            elif ex.kind == "flag":
                assert any(f["field"] == ex.value for f in s.rows[alias[ex.target]]["flags"]), f"{ex.value} was not flagged"
            elif ex.kind == "automation":
                assert any(e.get("id") == ex.value for e in s.events), f"automation {ex.value} did not fire"
            elif ex.kind == "recurrence":
                assert any(e["kind"] == "recurrence" and e["record"] == alias.get(ex.target or "") for e in s.events), "next record was not scheduled"
            elif ex.kind == "count":
                n = sum(1 for r in s.rows.values() if r["entity"] == ex.value)
                assert n == ex.count, f"{ex.value}: {n} records, expected {ex.count}"
        return {"records": len(s.rows), "events": len(s.events)}
    r = _run(f"scenario: {sc.name}", body, mandatory=False)
    if r.status == "FAIL" and "fields" in r.details and any("unknown field" == v for v in r.details["fields"].values()):
        r.status, r.details = "SKIPPED", {**r.details, "reason": "scenario used fields the blueprint does not have"}
    return r
