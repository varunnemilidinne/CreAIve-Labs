// Admin notifications: audiences, quiet hours, delivery queue.
// Used by /api/admin/notifications (compose, preview, test, send) and
// /api/notify/dispatch (sends what is due; runs every 10 minutes).
// Tables: sql/migration_notifications.sql + db/migrations/0010_notification_pipeline.sql (events, stages, outcomes).

import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { createHash } from "node:crypto"
import { sendDetailed } from "@/lib/push"

export type Kind = "service" | "promotion"
export type Channel = "ios" | "web"
export type Audience =
  | { type: "everyone" }
  | { type: "owners" }
  | { type: "staff" }
  | { type: "trade"; trade: string }
  | { type: "business"; tenant_id: string }

export const DEFAULT_TZ = "America/New_York"
export const QUIET_START = 21 // 9 PM
export const QUIET_END = 8 // 8 AM
export const LIMITS = { title: 50, body: 150 }

export function db(): SupabaseClient {
  return createClient(
    (process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co").replace(/\\n/g, "").trim(),
    (process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key").replace(/\\n/g, "").trim(),
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

// Token the dispatch workflow sends. Derived from the service key so no new
// secret is needed and the key itself never travels.
export function dispatchToken(): string {
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").replace(/\\n/g, "").trim()
  return key ? createHash("sha256").update(`${key}:notify-dispatch`).digest("hex") : ""
}

const isStaff = (role: string | null) => /staff|crew/.test(role ?? "")
const ADMIN_ROLES = new Set(["admin", "superadmin", "owner"])

// Supabase returns at most 1000 rows per request.
async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: any }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await q(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if (!data || data.length < 1000) return out
  }
}

function chunks<T>(arr: T[], n: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n))
  return out
}

export function audienceLabel(a: Audience, tenantName?: string): string {
  switch (a.type) {
    case "everyone": return "Everyone"
    case "owners": return "Business owners"
    case "staff": return "Staff and crew"
    case "trade": return `Trade: ${a.trade}`
    case "business": return `Business: ${tenantName ?? a.tenant_id}`
  }
}

export function validAudience(a: any): a is Audience {
  if (!a || typeof a !== "object") return false
  if (["everyone", "owners", "staff"].includes(a.type)) return true
  if (a.type === "trade") return typeof a.trade === "string" && a.trade.length > 0 && a.trade.length < 60
  if (a.type === "business") return typeof a.tenant_id === "string" && /^[0-9a-f-]{36}$/i.test(a.tenant_id)
  return false
}

// People in the audience (user ids). Promotions keep only opted-in users.

export type Segment = { tenant_id: string | null; trade: string | null; geo: string | null; role: string }

// Trade, city/state and role for each person, so any stage can be broken down by segment.
export async function segmentsFor(s: SupabaseClient, userIds: string[]): Promise<Map<string, Segment>> {
  const out = new Map<string, Segment>()
  const profiles: { id: string; role: string | null; tenant_id: string | null }[] = []
  for (const part of chunks(userIds, 300)) {
    const { data } = await s.from("profiles").select("id, role, tenant_id").in("id", part)
    profiles.push(...(data ?? []))
  }
  const tenantIds = [...new Set(profiles.map((p) => p.tenant_id).filter(Boolean))] as string[]
  const tenants = new Map<string, { business_type: string | null; business_city: string | null; store_address: string | null }>()
  for (const part of chunks(tenantIds, 300)) {
    const { data } = await s.from("tenants").select("id, business_type, business_city, store_address").in("id", part)
    data?.forEach((t: any) => tenants.set(t.id, t))
  }
  for (const p of profiles) {
    const t = p.tenant_id ? tenants.get(p.tenant_id) : undefined
    const state = t?.store_address?.match(/,\s*([A-Z]{2})\b\s*\d{5}/)?.[1] ?? null
    const geo = [t?.business_city, state].filter(Boolean).join(", ") || null
    const role = ADMIN_ROLES.has(p.role ?? "") && !p.tenant_id ? "admin" : isStaff(p.role) ? "staff" : "owner"
    out.set(p.id, { tenant_id: p.tenant_id, trade: t?.business_type ?? null, geo, role })
  }
  return out
}

export type EventRow = {
  campaign_id: string; delivery_id?: string | null; user_id?: string | null; type: string
  provider?: string | null; http_status?: number | null; reason?: string | null; provider_ref?: string | null
  latency_ms?: number | null; decision?: string | null; actor?: string | null; detail?: Record<string, unknown>
}

export async function logEvents(s: SupabaseClient, rows: EventRow[]) {
  for (const part of chunks(rows, 500)) {
    if (part.length) await s.from("notification_events").insert(part.map((r) => ({ actor: "system", detail: {}, ...r })))
  }
}

function withDeliveryParam(url: string | null | undefined, d: string): string | undefined {
  if (!url) return undefined
  return url + (url.includes("?") ? "&" : "?") + "nd=" + d
}

const RETRY_MINUTES = [1, 5, 15]   // temporary provider failures: 3 retries, then give up

export async function audienceUsers(s: SupabaseClient, a: Audience, kind: Kind): Promise<string[]> {
  let ids: string[]
  if (a.type === "trade" || a.type === "business") {
    const tenantIds = a.type === "business"
      ? [a.tenant_id]
      : (await all<{ id: string }>((f, t) => s.from("tenants").select("id").eq("business_type", a.trade).range(f, t))).map((r) => r.id)
    ids = []
    for (const part of chunks(tenantIds, 200)) {
      const rows = await all<{ id: string }>((f, t) => s.from("profiles").select("id").in("tenant_id", part).range(f, t))
      ids.push(...rows.map((r) => r.id))
    }
  } else {
    const rows = await all<{ id: string; role: string | null; tenant_id: string | null }>((f, t) => s.from("profiles").select("id, role, tenant_id").range(f, t))
    ids = rows
      .filter((r) => a.type === "everyone"
        || (a.type === "staff" && isStaff(r.role))
        || (a.type === "owners" && !!r.tenant_id && !isStaff(r.role) && !ADMIN_ROLES.has(r.role ?? "")))
      .map((r) => r.id)
  }
  ids = [...new Set(ids)]
  if (kind === "promotion" && ids.length) {
    const opted = new Set<string>()
    for (const part of chunks(ids, 300)) {
      const { data } = await s.from("notification_prefs").select("user_id").eq("promotions", true).in("user_id", part)
      data?.forEach((r: { user_id: string }) => opted.add(r.user_id))
    }
    ids = ids.filter((id) => opted.has(id))
  }
  return ids
}

type Sub = { user_id: string; endpoint: string; keys: any; channel: Channel; device_label?: string | null }

export async function devicesFor(s: SupabaseClient, userIds: string[], channels: Channel[]): Promise<Sub[]> {
  const out: Sub[] = []
  for (const part of chunks(userIds, 300)) {
    const rows = await all<{ user_id: string; endpoint: string; keys: any; device_label?: string | null }>((f, t) => s.from("push_subscriptions").select("user_id, endpoint, keys, device_label").in("user_id", part).range(f, t))
    for (const r of rows) {
      const channel: Channel = r.endpoint.startsWith("apns:") ? "ios" : "web"
      if (channels.includes(channel)) out.push({ ...r, channel })
    }
  }
  return out
}

export async function preview(s: SupabaseClient, a: Audience, kind: Kind, channels: Channel[]) {
  const users = await audienceUsers(s, a, kind)
  const subs = await devicesFor(s, users, channels)
  return { audience_users: users.length, reached: new Set(subs.map((x) => x.user_id)).size, devices: subs.length }
}

// When a message may arrive for someone in `tz`: now, or 8 AM local if it is
// currently 9 PM to 8 AM there.
export function releaseTime(now: Date, tz: string | null | undefined): Date {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: tz || DEFAULT_TZ, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(now)
  } catch {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: DEFAULT_TZ, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(now)
  }
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 12)
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0)
  let wait = 0
  if (h >= QUIET_START) wait = (24 - h + QUIET_END) * 60 - m
  else if (h < QUIET_END) wait = (QUIET_END - h) * 60 - m
  return new Date(now.getTime() + wait * 60_000)
}

// Turn a due campaign into delivery rows: one per device that will be sent, plus one "suppressed" row per person
// who stopped at a stage (not opted in to promotions, no device), so every stage can be drilled to the person.
export async function expandCampaign(s: SupabaseClient, c: any) {
  const resolved = await audienceUsers(s, c.audience as Audience, "service")          // before opt-in
  const optedIn = c.kind === "promotion" ? await audienceUsers(s, c.audience as Audience, "promotion") : resolved
  const optedSet = new Set(optedIn)
  const notOpted = resolved.filter((u) => !optedSet.has(u))
  const subs = await devicesFor(s, optedIn, c.channels as Channel[])
  const withDevice = new Set(subs.map((x) => x.user_id))
  const noDevice = optedIn.filter((u) => !withDevice.has(u))
  const seg = await segmentsFor(s, resolved)
  const tz = new Map<string, string | null>()
  for (const part of chunks([...withDevice], 300)) {
    const { data } = await s.from("notification_prefs").select("user_id, tz").in("user_id", part)
    data?.forEach((r: { user_id: string; tz: string | null }) => tz.set(r.user_id, r.tz))
  }
  const now = new Date()
  const segOf = (u: string) => { const g = seg.get(u); return { tenant_id: g?.tenant_id ?? null, trade: g?.trade ?? null, geo: g?.geo ?? null, role: g?.role ?? null } }
  const sendRows = subs.map((x) => {
    const due = releaseTime(now, tz.get(x.user_id))
    return {
      campaign_id: c.id, user_id: x.user_id, endpoint: x.endpoint, channel: x.channel, due_at: due.toISOString(),
      held_quiet: due.getTime() - now.getTime() > 60_000, platform: x.channel,
      device_label: x.device_label ?? (x.channel === "ios" ? "iPhone (CreAIve app)" : "Web browser"),
      provider: x.channel === "ios" ? "apns" : "webpush", ...segOf(x.user_id),
    }
  })
  const suppressed = [
    ...notOpted.map((u) => ({ user_id: u, stage: "opt_in" })),
    ...noDevice.map((u) => ({ user_id: u, stage: "no_device" })),
  ].map((r) => ({ campaign_id: c.id, user_id: r.user_id, endpoint: null, channel: null, due_at: now.toISOString(),
                  status: "suppressed", stage: r.stage, decision: "none", ...segOf(r.user_id) }))
  for (const part of chunks([...sendRows, ...suppressed], 500)) {
    const { error } = await s.from("notification_deliveries").insert(part)
    if (error) throw new Error(error.message)
  }
  const stage_counts = {
    audience_resolved: resolved.length, opted_in: optedIn.length, not_opted_in: notOpted.length,
    with_device: withDevice.size, no_device: noDevice.length, devices: subs.length,
    held_quiet: sendRows.filter((r) => r.held_quiet).length,
  }
  await s.from("notification_campaigns").update({
    status: sendRows.length ? "sending" : "sent", expanded_at: now.toISOString(), finished_at: sendRows.length ? null : now.toISOString(),
    audience_users: optedIn.length, reached: withDevice.size, devices: subs.length, stage_counts,
  }).eq("id", c.id)
  await logEvents(s, [{ campaign_id: c.id, type: "audience_resolved", detail: stage_counts }])
}

async function count(q: PromiseLike<{ count: number | null }>) {
  return (await q).count ?? 0
}

export async function refreshCounts(s: SupabaseClient, campaignId: string) {
  const base = () => s.from("notification_deliveries").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId)
  const [sent, failed, opened, pending] = await Promise.all([
    count(base().eq("status", "sent")),
    count(base().in("status", ["failed", "dead"])),
    count(base().not("opened_at", "is", null)),
    count(base().eq("status", "pending")),
  ])
  const patch: Record<string, unknown> = { sent_count: sent, failed_count: failed, opened_count: opened }
  if (pending === 0) {
    const { data } = await s.from("notification_campaigns").select("status").eq("id", campaignId).maybeSingle()
    if (data?.status === "sending") Object.assign(patch, { status: "sent", finished_at: new Date().toISOString() })
  }
  await s.from("notification_campaigns").update(patch).eq("id", campaignId)
}

// Expand due campaigns, then send due deliveries until the time budget ends.
// `campaignId` scopes the run to one campaign (tests and manual retries); production runs are unscoped.
export async function dispatch(budgetMs = 45_000, opts: { campaignId?: string } = {}) {
  const s = db()
  const started = Date.now()
  const nowIso = () => new Date().toISOString()

  let dueQ = s.from("notification_campaigns").select("*").eq("status", "scheduled").lte("send_at", nowIso()).is("expanded_at", null)
  if (opts.campaignId) dueQ = dueQ.eq("id", opts.campaignId)
  const { data: due } = await dueQ.limit(20)
  for (const c of due ?? []) {
    try { await expandCampaign(s, c) } catch {
      await s.from("notification_campaigns").update({ status: "failed", finished_at: nowIso() }).eq("id", c.id)
    }
  }

  const touched = new Set<string>()
  let sent = 0, failed = 0
  while (Date.now() - started < budgetMs) {
    let batchQ = s.from("notification_deliveries")
      .select("id, campaign_id, endpoint, user_id, attempts")
      .eq("status", "pending").not("endpoint", "is", null).lte("due_at", nowIso())
    if (opts.campaignId) batchQ = batchQ.eq("campaign_id", opts.campaignId)
    const { data: batch } = await batchQ.limit(300)
    if (!batch?.length) break
    const campaignIds = [...new Set(batch.map((b) => b.campaign_id))]
    const { data: camps } = await s.from("notification_campaigns").select("id, title, body, url, status, kind").in("id", campaignIds)
    const byId = new Map((camps ?? []).map((c) => [c.id, c]))
    const { data: subs } = await s.from("push_subscriptions").select("endpoint, keys").in("endpoint", [...new Set(batch.map((b) => b.endpoint))])
    const keys = new Map((subs ?? []).map((x) => [x.endpoint, x.keys]))

    const events: EventRow[] = []
    const updates: { id: string; patch: Record<string, unknown> }[] = []
    const deadEndpoints: string[] = []
    const queue = [...batch]
    await Promise.all(Array.from({ length: 25 }, async () => {
      for (let d = queue.shift(); d; d = queue.shift()) {
        touched.add(d.campaign_id)
        const c = byId.get(d.campaign_id)
        if (!c || c.status === "cancelled") { updates.push({ id: d.id, patch: { status: "cancelled" } }); continue }
        if (!keys.has(d.endpoint)) {
          updates.push({ id: d.id, patch: { status: "dead", decision: "remove_device", provider_reason: "device no longer registered" } })
          events.push({ campaign_id: d.campaign_id, delivery_id: d.id, user_id: d.user_id, type: "provider_rejected", reason: "device no longer registered", decision: "remove_device" })
          continue
        }
        const attempt = (d.attempts ?? 0) + 1
        const r = await sendDetailed(d.endpoint, keys.get(d.endpoint), {
          title: c.title, body: c.body, url: withDeliveryParam(c.url, d.id), tag: `c-${c.id}`, d: d.id, k: c.kind,
        })
        const base = { attempts: attempt, provider: r.provider, provider_status: r.httpStatus, provider_reason: r.reason, provider_ref: r.ref }
        const ev = { campaign_id: d.campaign_id, delivery_id: d.id, user_id: d.user_id, provider: r.provider, http_status: r.httpStatus,
                     reason: r.reason, provider_ref: r.ref, latency_ms: r.latencyMs, detail: { attempt } }
        events.push({ ...ev, type: "send_attempt" })
        if (r.result === "sent") {
          updates.push({ id: d.id, patch: { ...base, status: "sent", sent_at: nowIso(), decision: "none", error: null } })
          events.push({ ...ev, type: "provider_accepted", decision: "none" })
        } else if (r.result === "dead") {
          updates.push({ id: d.id, patch: { ...base, status: "dead", decision: "remove_device", error: r.reason } })
          deadEndpoints.push(d.endpoint)
          events.push({ ...ev, type: "provider_rejected", decision: "remove_device" }, { ...ev, type: "device_removed", decision: "remove_device" })
        } else if (r.result === "failed" && attempt <= RETRY_MINUTES.length) {
          const next = new Date(Date.now() + RETRY_MINUTES[attempt - 1] * 60_000).toISOString()
          updates.push({ id: d.id, patch: { ...base, status: "pending", due_at: next, decision: "retry", error: r.reason } })
          events.push({ ...ev, type: "provider_rejected", decision: "retry" }, { ...ev, type: "retry_scheduled", decision: "retry", detail: { attempt, next_at: next } })
        } else {
          updates.push({ id: d.id, patch: { ...base, status: "failed", decision: "give_up", error: r.reason } })
          events.push({ ...ev, type: "provider_rejected", decision: "give_up" })
        }
      }
    }))
    await Promise.all(Array.from({ length: 10 }, async () => {
      for (let u = updates.shift(); u; u = updates.shift()) await s.from("notification_deliveries").update(u.patch).eq("id", u.id)
    }))
    await logEvents(s, events)
    if (deadEndpoints.length) await s.from("push_subscriptions").delete().in("endpoint", deadEndpoints)
    sent += events.filter((e) => e.type === "provider_accepted").length
    failed += events.filter((e) => e.type === "provider_rejected").length
  }
  for (const id of touched) await refreshCounts(s, id)

  // Campaigns whose last deliveries were already handled.
  let openQ = s.from("notification_campaigns").select("id").eq("status", "sending")
  if (opts.campaignId) openQ = openQ.eq("id", opts.campaignId)
  const { data: open } = await openQ.limit(50)
  for (const c of open ?? []) if (!touched.has(c.id)) await refreshCounts(s, c.id)

  const outcomes = Date.now() - started < budgetMs + 10_000 ? await evaluateOutcomes(s, opts.campaignId) : 0
  return { expanded: due?.length ?? 0, sent, failed, conversions: outcomes, ms: Date.now() - started }
}

// Business outcome per the campaign goal, within its window after the person opened it:
//   destination      the page the notification linked to loaded
//   tenant_activity  a new order, booking or record in their business
const ACTIVITY_TABLES = ["orders", "reservations", "os_records"] as const

export async function evaluateOutcomes(s: SupabaseClient, campaignId?: string): Promise<number> {
  const since = new Date(Date.now() - 8 * 86400_000).toISOString()
  let q = s.from("notification_campaigns").select("id, goal").gte("send_at", since).in("status", ["sending", "sent"])
  if (campaignId) q = q.eq("id", campaignId)
  const { data: camps } = await q
  let converted = 0
  for (const c of camps ?? []) {
    const goal = (c.goal ?? { type: "destination", window_hours: 72 }) as { type: string; window_hours?: number }
    const windowMs = (goal.window_hours ?? 72) * 3600_000
    const { data: ds } = await s.from("notification_deliveries").select("id, user_id, tenant_id, opened_at, destination_at")
      .eq("campaign_id", c.id).not("opened_at", "is", null).is("converted_at", null).limit(500)
    for (const d of ds ?? []) {
      let at: string | null = null, ref: string | null = null
      if (goal.type === "destination" && d.destination_at) { at = d.destination_at; ref = "destination" }
      if (goal.type === "tenant_activity" && d.tenant_id) {
        const until = new Date(new Date(d.opened_at).getTime() + windowMs).toISOString()
        for (const t of ACTIVITY_TABLES) {
          const { data } = await s.from(t).select("id, created_at").eq("tenant_id", d.tenant_id).gte("created_at", d.opened_at).lte("created_at", until).order("created_at").limit(1)
          if (data?.[0]) { at = data[0].created_at; ref = `${t}:${data[0].id}`; break }
        }
      }
      if (at) {
        await s.from("notification_deliveries").update({ converted_at: at, conversion_ref: ref }).eq("id", d.id)
        await logEvents(s, [{ campaign_id: c.id, delivery_id: d.id, user_id: d.user_id, type: "converted", detail: { goal: goal.type, ref } }])
        converted++
      }
    }
  }
  return converted
}
