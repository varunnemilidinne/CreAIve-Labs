"""Phone intake (canonical implementation; the product API calls it and replays run it).
Every extracted value must carry a verbatim quote from the transcript (checked in code);
code applies the phone_intake policy to decide ANSWER / ABSTAIN / ESCALATE."""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from ..agents.loop import run_agent
from ..observability.context import RequestContext
from ..observability.traces import TraceRecorder
from ..reliability import calibration
from ..reliability.decisions import band, decide
from ..router.model_router import TaskClass
from .blueprint import OSBlueprint, OSEntity, OSField
from .records import coerce


class Extracted(BaseModel):
    field: str                  # "customer.<key>" or "<key>" of the intake entity
    value: Any
    quote: str


class IntakeExtraction(BaseModel):
    decision: Literal["ANSWER", "ABSTAIN", "ESCALATE"]
    reason: str = Field(default="", max_length=300)
    values: list[Extracted] = Field(default_factory=list)


class IntakeResult(BaseModel):
    decision: str
    reason: str
    customer: dict = Field(default_factory=dict)
    request: dict = Field(default_factory=dict)
    plan: dict = Field(default_factory=dict)                # exact writes: {customer_entity, customer_data, intake_entity, request_data, to_confirm}
    evidence: list[dict] = Field(default_factory=list)      # {field, value, quote}
    rejected: list[dict] = Field(default_factory=list)      # values dropped by code, with why
    band: str
    prediction_id: str | None = None


def _norm(s: str) -> str:
    """Case, punctuation and whitespace-insensitive form used to check quotes against the transcript."""
    import re
    return " ".join(re.sub(r"[^a-z0-9@.+ ]", " ", s.lower().replace("\u2019", "'").replace("'", "")).split())


def _fields(bp: OSBlueprint) -> tuple[OSEntity, OSEntity, list[tuple[str, OSField]]]:
    cust = next(e for e in bp.entities if e.role == "customer")
    ie = next(e for e in bp.entities if e.id == bp.phone_agent.intake_entity)
    wanted = []
    for c in bp.phone_agent.collects:
        ent, key = (cust, c[9:]) if c.startswith("customer.") else (ie, c)
        f = next((x for x in ent.fields if x.key == key), None)
        if f and f.type not in ("reference", "photo"):
            wanted.append((c, f))
    return cust, ie, wanted


def verify(bp: OSBlueprint, transcript: str, ex: IntakeExtraction) -> tuple[dict, dict, list[dict], list[dict]]:
    """Keep only values whose quote is verbatim in the transcript and whose value is valid for the field."""
    _, _, wanted = _fields(bp)
    allowed = dict(wanted)
    t = _norm(transcript)
    customer, request, evidence, rejected = {}, {}, [], []
    for v in ex.values:
        f = allowed.get(v.field)
        if not f:
            rejected.append({"field": v.field, "why": "not a field the phone agent collects"})
            continue
        quoted = bool(v.quote) and len(v.quote) >= 3 and _norm(v.quote) in t
        # a text value that itself appears in the transcript is its own evidence (names, streets)
        literal = isinstance(v.value, str) and len(v.value) >= 3 and f.type in ("text", "address", "long_text", "email") and _norm(v.value) in t
        if not quoted and not literal:
            rejected.append({"field": v.field, "why": "quote is not in the transcript", "quote": (v.quote or "")[:120], "value": str(v.value)[:120]})
            continue
        if not quoted:
            v.quote = str(v.value)
        val, err = coerce(f.type, v.value, f.choices)
        if err:
            rejected.append({"field": v.field, "why": err})
            continue
        (customer if v.field.startswith("customer.") else request)[v.field.removeprefix("customer.")] = val
        evidence.append({"field": v.field, "value": val, "quote": v.quote[:120]})
    return customer, request, evidence, rejected


async def extract(ctx: RequestContext, rec: TraceRecorder, bp: OSBlueprint, transcript: str, today: str, *,
                  subject: str | None = None, record_prediction: bool = True) -> IntakeResult:
    cust, ie, wanted = _fields(bp)
    spec = "\n".join(f"- {k}: {f.label} ({f.type}{'; one of ' + str(f.choices) if f.choices else ''}{'; required' if f.required else ''})"
                     for k, f in wanted)
    content = (f"BUSINESS: {bp.brand.name} ({bp.trade_label}). Today is {today}.\nFIELDS YOU MAY FILL\n{spec}\n\n"
               f"TRANSCRIPT\n{transcript[:14000]}\n\nReturn the result with emit_result.")
    res = await run_agent(ctx, rec, role="assistant", prompt_id="os_phone_intake", task=TaskClass.EXTRACTION, user_content=content,
                          response_model=IntakeExtraction, max_steps=2, max_tokens=1500, temperature=0)
    ex: IntakeExtraction = res.structured or IntakeExtraction(decision="ABSTAIN", reason=res.error or "no structured output")
    customer, request, evidence, rejected = verify(bp, transcript, ex)
    decision = decide("phone_intake", evidence_units=len(evidence), model_decision=ex.decision)
    b = band(len(evidence), verified=len(evidence), conflicts=0)
    out = IntakeResult(decision=decision, reason=ex.reason, customer=customer, request=request, evidence=evidence, rejected=rejected, band=b)
    if record_prediction:
        out.prediction_id = await calibration.record(ctx, "phone_intake", {"customer": customer, "request": request, "entity": ie.id},
                                                     decision=decision, band=b, subject=subject, trade=bp.trade,
                                                     prompt_id=rec.prompt_id, prompt_version=rec.prompt_version, policy_version="phone_intake.v1")
    return out


def plan_writes(bp: OSBlueprint, res: "IntakeResult", caller_phone: str | None, today: str, summary: str = "") -> dict:
    """The exact records the product writes for this call (the TypeScript API applies this plan verbatim).
    A caller rarely gives every required detail: dates default to today and text to "To confirm", both listed for the owner."""
    from .records import normalize_phone
    cust, ie, _ = _fields(bp)
    phone_key = next((f.key for f in cust.fields if f.type == "phone"), None)
    phone = normalize_phone(caller_phone) if caller_phone else None
    customer = dict(res.customer)
    if phone_key and phone and not customer.get(phone_key):
        customer[phone_key] = phone
    if not customer.get(cust.title_field):
        customer[cust.title_field] = f"Caller {phone[-4:]}" if phone else "New caller"
    to_confirm: list[str] = []
    for f in cust.fields:
        if f.required and customer.get(f.key) in (None, "") and f.type in ("text", "address", "long_text"):
            customer[f.key] = "To confirm"
            to_confirm.append(f"{cust.label} {f.label}")
    request: dict | None = None
    if ie.id != cust.id and res.decision == "ANSWER":
        request = dict(res.request)
        for f in ie.fields:
            if not f.required or request.get(f.key) is not None or f.key == ie.customer_field:
                continue
            if f.type == "date":
                request[f.key] = today
                to_confirm.append(f"{f.label} (set to today)")
            elif f.type in ("text", "long_text", "address"):
                request[f.key] = "To confirm"
                to_confirm.append(f.label)
        notes = next((f for f in ie.fields if f.key == "notes" and f.type in ("long_text", "text")), None)
        if notes:
            parts = [str(request.get(notes.key) or ""), summary, f"To confirm with caller: {', '.join(to_confirm)}" if to_confirm else ""]
            request[notes.key] = "\n".join(p for p in parts if p)[:4900]
    return {"customer_entity": cust.id, "customer_data": customer, "phone_key": phone_key, "phone": phone,
            "intake_entity": ie.id if ie.id != cust.id else None, "customer_field": ie.customer_field, "request_data": request,
            "to_confirm": to_confirm}
