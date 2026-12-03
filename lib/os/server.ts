// Server-side OS record store: auth, validated writes, customer mirror,
// automations and recurrence. Every /api/os route and the phone intake use this.
import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import type { NextRequest } from "next/server"
import { sendToTenantOwners } from "@/lib/push"
import { appendStop, canSend } from "@/lib/sms-guard"
import { sendAutoReviewSMS } from "@/lib/send-review-sms"
import { todayIn } from "./query"
import { logDecision, resolveRecordPrediction } from "./audit"
import { convertFor, mapRecord, nextOccurrence, outOfRange, renderTemplate, triggered, validateRecord, validateStatus, REPEATS } from "./records"
import type { OSAutomation, OSBlueprint, OSEntity, OSRecord, RangeFlag } from "./types"

const clean = (v?: string) => (v ?? "").replace(/\\n/g, "").trim()

let _admin: SupabaseClient | null = null
export function admin(): SupabaseClient {
  if (!_admin) _admin = createClient(clean(process.env.NEXT_PUBLIC_SUPABASE_URL) || "https://placeholder.supabase.co",
    clean(process.env.SUPABASE_SERVICE_ROLE_KEY) || "placeholder-key", { auth: { autoRefreshToken: false, persistSession: false } })
  return _admin
}

export class OSError extends Error {
  constructor(message: string, public status = 400, public details?: Record<string, string>) { super(message) }
}

export type OSContext = { userId: string; tenantId: string; role: string; isOwner: boolean; preview: string | null }

export async function osAuth(req: NextRequest): Promise<OSContext> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "")
  if (!token) throw new OSError("Sign in required", 401)
  const { data: { user } } = await admin().auth.getUser(token)
  if (!user) throw new OSError("Sign in required", 401)
  const { data: profile } = await admin().from("profiles").select("tenant_id, role").eq("id", user.id).single()
  if (!profile?.tenant_id) throw new OSError("No business is linked to this login", 403)
  const role = profile.role ?? ""
  return { userId: user.id, tenantId: profile.tenant_id, role, isOwner: !/staff|crew/.test(role), preview: req.headers.get("x-os-preview") }
}

export type Published = { id: string; blueprint: OSBlueprint; approved: string[]; version: number; workflow_id: string | null }

// previewId: a validated, not yet published blueprint of this business (browser verification before publishing).
export async function publishedBlueprint(tenantId: string, previewId?: string | null): Promise<Published> {
  let q = admin().from("os_blueprints").select("id, blueprint, approved_automations, version, workflow_id").eq("tenant_id", tenantId)
  q = previewId && /^[0-9a-f-]{36}$/.test(previewId) ? q.eq("id", previewId).in("status", ["validated", "published"]) : q.eq("status", "published")
  const { data } = await q.order("version", { ascending: false }).limit(1)
  const row = data?.[0]
  if (!row) throw new OSError("This business has no published operating system yet", 404)
  return { id: row.id, blueprint: row.blueprint as OSBlueprint, approved: row.approved_automations ?? [], version: row.version, workflow_id: row.workflow_id }
}

export function entityOf(bp: OSBlueprint, id: string): OSEntity {
  const e = bp.entities.find((x) => x.id === id)
  if (!e) throw new OSError(`Unknown record type ${id}`, 404)
  return e
}

const customerEntity = (bp: OSBlueprint) => bp.entities.find((e) => e.role === "customer")!

function toRecord(row: Record<string, unknown>): OSRecord {
  return { id: row.id as string, entity: row.entity as string, data: (row.data ?? {}) as Record<string, unknown>, status: (row.status as string) ?? null,
    repeat: (row.repeat as string) ?? null, customer_id: (row.customer_id as string) ?? null, flags: (row.flags ?? []) as RangeFlag[],
    created_at: row.created_at as string, updated_at: row.updated_at as string, source: row.source as string }
}

export async function getRecord(tenantId: string, id: string): Promise<OSRecord | null> {
  const { data } = await admin().from("os_records").select("*").eq("tenant_id", tenantId).eq("id", id).is("deleted_at", null).maybeSingle()
  return data ? toRecord(data) : null
}

async function checkReferences(tenantId: string, entity: OSEntity, data: Record<string, unknown>): Promise<Record<string, string>> {
  const errors: Record<string, string> = {}
  for (const f of entity.fields) {
    const v = data[f.key]
    if (f.type !== "reference" || typeof v !== "string") continue
    const { data: ref } = await admin().from("os_records").select("id").eq("tenant_id", tenantId).eq("entity", f.ref_entity!).eq("id", v).is("deleted_at", null).maybeSingle()
    if (!ref) errors[f.key] = "refers to a record that does not exist"
  }
  return errors
}

// Customers are mirrored into customer_profiles so texts, loyalty, win-back and the business brain see them.
async function mirrorCustomer(tenantId: string, trade: string, entity: OSEntity, data: Record<string, unknown>): Promise<string | null> {
  const phoneField = entity.fields.find((f) => f.type === "phone")
  const phone = phoneField ? data[phoneField.key] : null
  if (typeof phone !== "string") return null
  const name = String(data[entity.title_field] ?? "") || null
  const { data: existing } = await admin().from("customer_profiles").select("id").eq("tenant_id", tenantId).eq("phone", phone).maybeSingle()
  if (existing) {
    await admin().from("customer_profiles").update({ name, business_type: trade, updated_at: new Date().toISOString() }).eq("id", existing.id)
    return existing.id
  }
  const { data: created } = await admin().from("customer_profiles").insert([{ tenant_id: tenantId, phone, name, business_type: trade, visit_count: 0 }]).select("id").single()
  return created?.id ?? null
}

async function logEvent(tenantId: string, recordId: string | null, entity: string, kind: string, status: string, detail: Record<string, unknown>, automationId?: string) {
  await admin().from("os_events").insert([{ tenant_id: tenantId, record_id: recordId, entity, kind, status, detail, automation_id: automationId ?? null }])
}

export type WriteInput = { entity: string; data: Record<string, unknown>; status?: string | null; repeat?: string | null; source?: string }

// Create (id undefined) or update. Validates everything; runs automations and recurrence.
export async function writeRecord(ctx: { tenantId: string; userId?: string | null }, pub: Published, input: WriteInput, id?: string, depth = 0): Promise<OSRecord> {
  const bp = pub.blueprint
  const entity = entityOf(bp, input.entity)
  const before = id ? await getRecord(ctx.tenantId, id) : null
  if (id && !before) throw new OSError("Record not found", 404)
  if (before && before.entity !== entity.id) throw new OSError("Record type cannot change")

  const { clean: data, errors } = validateRecord(entity, input.data ?? {}, Boolean(before))
  const merged = { ...(before?.data ?? {}), ...data }
  for (const k of Object.keys(merged)) if (merged[k] === null) delete merged[k]
  Object.assign(errors, await checkReferences(ctx.tenantId, entity, data))
  const [status, statusErr] = input.status === undefined && before ? [before.status, null] : validateStatus(entity, input.status ?? null)
  if (statusErr) errors.status = statusErr
  let repeat = before?.repeat ?? null
  if (input.repeat !== undefined) {
    if (input.repeat && !entity.recurring) errors.repeat = "this record type does not repeat"
    else if (input.repeat && !(REPEATS as readonly string[]).includes(input.repeat)) errors.repeat = "must be none, weekly, biweekly or monthly"
    else repeat = input.repeat || null
  }
  if (Object.keys(errors).length) throw new OSError("Please fix the highlighted fields", 422, errors)

  const flags = outOfRange(entity, merged)
  const trade = bp.trade
  const row: Record<string, unknown> = { tenant_id: ctx.tenantId, entity: entity.id, data: merged, status, repeat, flags, updated_at: new Date().toISOString() }
  if (entity.role === "customer") row.customer_profile_id = await mirrorCustomer(ctx.tenantId, trade, entity, merged)
  else row.customer_id = entity.customer_field ? (merged[entity.customer_field] as string) ?? null : null

  let saved: Record<string, unknown>
  if (before) {
    const { data: upd, error } = await admin().from("os_records").update(row).eq("id", before.id).eq("tenant_id", ctx.tenantId).select("*").single()
    if (error) throw new OSError(error.message, 500)
    saved = upd
  } else {
    const { data: ins, error } = await admin().from("os_records").insert([{ ...row, source: input.source ?? "dashboard", created_by: ctx.userId ?? null }]).select("*").single()
    if (error) throw new OSError(error.message, 500)
    saved = ins
    if (entity.role === "customer") await admin().from("os_records").update({ customer_id: ins.id }).eq("id", ins.id)
  }
  const rec = toRecord(saved)
  if (before && before.source === "phone" && input.source !== "verify" && depth === 0) {
    const changed = Object.keys(data).filter((k) => JSON.stringify(data[k] ?? null) !== JSON.stringify(before.data[k] ?? null))
    const first = entity.statuses?.[0]?.id
    await resolveRecordPrediction(ctx.tenantId, rec.id, { changed, statusAdvanced: !!status && status !== first && before.status === first }).catch(() => {})
  }

  const dry = input.source === "verify"   // browser verification: nothing reaches customers or phones
  if (depth === 0) {
    for (const a of triggered(bp, entity.id, before ? before.data : null, before?.status ?? null, status, before?.flags ?? [], flags)) {
      await runAutomation(ctx, pub, a, entity, rec, dry).catch((e) => logEvent(ctx.tenantId, rec.id, entity.id, "automation", "failed", { error: String(e).slice(0, 300) }, a.id))
    }
    const done = new Set((entity.statuses ?? []).filter((s) => s.done).map((s) => s.id))
    const justDone = status && done.has(status) && (!before || !done.has(before.status ?? ""))
    if (justDone && entity.recurring && repeat && repeat !== "none" && entity.date_field && typeof merged[entity.date_field] === "string") {
      const next = nextOccurrence(merged[entity.date_field] as string, repeat)
      if (next) {
        const carry = Object.fromEntries(entity.fields.filter((f) => f.safe_min == null && f.safe_max == null && f.type !== "photo" && f.key !== "notes").map((f) => [f.key, merged[f.key]]).filter(([, v]) => v !== undefined))
        const n = await writeRecord(ctx, pub, { entity: entity.id, data: { ...carry, [entity.date_field]: next }, repeat, source: dry ? "verify" : "recurrence" }, undefined, depth + 1)
        await logEvent(ctx.tenantId, rec.id, entity.id, "recurrence", "done", { next_id: n.id, date: next })
      }
    }
    if (justDone && !dry && entity.role === "work" && bp.features.includes("reviews") && rec.customer_id) {
      const cust = await getRecord(ctx.tenantId, rec.customer_id)
      const ce = customerEntity(bp)
      const phone = cust?.data[ce.fields.find((f) => f.type === "phone")?.key ?? ""]
      if (typeof phone === "string") {
        const r = await sendAutoReviewSMS({ tenantId: ctx.tenantId, jobId: rec.id, customerPhone: phone, customerName: String(cust?.data[ce.title_field] ?? ""), businessType: trade })
        await logEvent(ctx.tenantId, rec.id, entity.id, "review_request", r.sent ? "sent" : "skipped", { reason: r.reason })
      }
    }
  }
  return rec
}

async function runAutomation(ctx: { tenantId: string; userId?: string | null }, pub: Published, a: OSAutomation, entity: OSEntity, rec: OSRecord, dry = false) {
  const result = await runAutomationInner(ctx, pub, a, entity, rec, dry)
  const st = entity.statuses?.find((s) => s.id === rec.status)?.label
  await logDecision({ tenantId: ctx.tenantId, actor: `automation:${a.id}`, action: a.action, mode: dry ? "verification" : a.requires_approval !== false && !pub.approved.includes(a.id) ? "shadow" : "autonomous",
    decision: result.status === "needs_approval" ? "ABSTAIN" : "ANSWER",
    signal: { trigger: a.trigger, record: rec.id, entity: entity.id, status: st ?? null, flags: rec.flags },
    evidence: [{ record: rec.id, fields: Object.fromEntries(Object.entries(rec.data).slice(0, 12)) }],
    summary: `${a.label}: ${result.status === "needs_approval" ? "would have run; waiting for the owner to turn it on" : result.status}`,
    tool: a.action, validation: { approved: pub.approved.includes(a.id) || a.requires_approval === false, dry }, outcome: result, recordId: rec.id }).catch(() => {})
}

async function runAutomationInner(ctx: { tenantId: string; userId?: string | null }, pub: Published, a: OSAutomation, entity: OSEntity, rec: OSRecord, dry = false): Promise<Record<string, unknown>> {
  const bp = pub.blueprint
  const done = async (status: string, detail: Record<string, unknown>) => { await logEvent(ctx.tenantId, rec.id, entity.id, "automation", status, detail, a.id); return { status, ...detail } }
  const ce = customerEntity(bp)
  const cust = entity.role === "customer" ? rec : rec.customer_id ? await getRecord(ctx.tenantId, rec.customer_id) : null
  const extras: Record<string, string> = { "business.name": bp.brand.name, "customer.name": String(cust?.data[ce.title_field] ?? ""),
    status: (entity.statuses ?? []).find((s) => s.id === rec.status)?.label ?? "", date: entity.date_field ? String(rec.data[entity.date_field] ?? "") : "" }
  if (a.action === "create_record") {
    const n = await writeRecord(ctx, pub, { entity: a.target_entity!, data: convertFor(entityOf(bp, a.target_entity!), mapRecord(a, rec.data, todayIn(bp.timezone), rec.id, rec.customer_id)), source: dry ? "verify" : `automation:${a.id}` }, undefined, 1)
    return done("done", { created: n.id })
  }
  const text = renderTemplate(a.template ?? "", rec.data, extras)
  if (dry) return done("skipped", { text, reason: "verification run" })
  if (a.action === "notify_owner") {
    const n = await sendToTenantOwners(ctx.tenantId, { title: bp.brand.name, body: text.slice(0, 150), url: `/dashboard/os/r/${rec.id}` })
    return done("done", { text, devices: n })
  }
  // sms_customer: off until the owner approves this automation.
  if (a.requires_approval !== false && !pub.approved.includes(a.id)) return done("needs_approval", { text })
  const phone = cust?.data[ce.fields.find((f) => f.type === "phone")?.key ?? ""]
  if (typeof phone !== "string") return done("skipped", { reason: "no customer phone" })
  const guard = await canSend(phone)
  if (!guard.ok) return done("skipped", { reason: guard.reason })
  const { data: s } = await admin().from("tenant_settings").select("twilio_account_sid, twilio_auth_token, twilio_phone").eq("tenant_id", ctx.tenantId).maybeSingle()
  const sid = s?.twilio_account_sid || clean(process.env.TWILIO_ACCOUNT_SID)
  const tok = s?.twilio_auth_token || clean(process.env.TWILIO_AUTH_TOKEN)
  const from = s?.twilio_phone || clean(process.env.TWILIO_PHONE_NUMBER)
  if (!sid || !tok || !from) return done("skipped", { reason: "texting is not set up" })
  const twilio = (await import("twilio")).default(sid, tok)
  await twilio.messages.create({ to: phone, from, body: appendStop(text) })
  return done("sent", { text })
}

export async function deleteRecord(tenantId: string, id: string) {
  const { error } = await admin().from("os_records").update({ deleted_at: new Date().toISOString() }).eq("tenant_id", tenantId).eq("id", id)
  if (error) throw new OSError(error.message, 500)
  await resolveRecordPrediction(tenantId, id, { deleted: true }).catch(() => {})
}

export function errorResponse(e: unknown) {
  if (e instanceof OSError) return Response.json({ error: e.message, fields: e.details }, { status: e.status })
  // runtime errors keep their status (a missing system is a 404, not a server error)
  const status = (e as { status?: number })?.status
  if (typeof status === "number" && status >= 400 && status < 500) return Response.json({ error: (e as Error).message }, { status })
  console.error("[os]", e)
  return Response.json({ error: "Something went wrong" }, { status: 500 })
}

// Staff logins never receive fields the blueprint marks sensitive (codes, medical notes).
export function redact<T extends { entity: string; data: Record<string, unknown> }>(bp: OSBlueprint, ctx: OSContext, rows: T[]): T[] {
  if (ctx.isOwner) return rows
  const hidden = new Map(bp.entities.map((e) => [e.id, new Set(e.fields.filter((f) => f.sensitive).map((f) => f.key))]))
  return rows.map((r) => {
    const h = hidden.get(r.entity)
    if (!h?.size) return r
    return { ...r, data: Object.fromEntries(Object.entries(r.data).filter(([k]) => !h.has(k))) }
  })
}

export function blueprintFor(ctx: OSContext, bp: OSBlueprint): OSBlueprint {
  if (ctx.isOwner) return bp
  return { ...bp, entities: bp.entities.map((e) => ({ ...e, fields: e.fields.filter((f) => !f.sensitive) })) }
}
