/* eslint-disable @typescript-eslint/no-explicit-any -- Supabase rows joined across tables */
import { db, logEvents } from "@/lib/notifications"

export const dynamic = "force-dynamic"

// Notification campaign analytics: pipeline stages (each drillable), time series, cost, segment comparison,
// person/device lists, and the provider trace of any delivery with its retry/suppress decision.
// Used by /api/admin/notifications/[id]; kept here so it can be tested without an admin session.

type Row = {
  id: string; user_id: string; status: string; stage: string | null; platform: string | null; device_label: string | null
  trade: string | null; geo: string | null; role: string | null; tenant_id: string | null; held_quiet: boolean
  provider: string | null; provider_status: number | null; provider_reason: string | null; attempts: number; decision: string | null
  sent_at: string | null; delivered_at: string | null; opened_at: string | null; clicked_at: string | null
  destination_at: string | null; converted_at: string | null; unsubscribed_at: string | null; complained_at: string | null
}
const COLS = "id,user_id,status,stage,platform,device_label,trade,geo,role,tenant_id,held_quiet,provider,provider_status,provider_reason,attempts,decision,sent_at,delivered_at,opened_at,clicked_at,destination_at,converted_at,unsubscribed_at,complained_at"
export const DIMS = ["trade", "platform", "geo", "role"] as const
export type Dim = typeof DIMS[number]

// Web push is confirmed by the browser; for iPhone, acceptance by Apple is the best signal until the app reports receipt.
const delivered = (r: Row) => (r.platform === "web" ? !!r.delivered_at : r.status === "sent")
const sentRow = (r: Row) => r.status !== "suppressed" && !!r.platform

// Each stage: who reached it, and who stopped there (with the reason shown in lists).
export const STAGES: { key: string; name: string; reached: (r: Row) => boolean; dropped?: (r: Row) => boolean; unit: "people" | "devices" }[] = [
  { key: "audience", name: "Audience resolved", reached: () => true, unit: "people" },
  { key: "opt_in", name: "Opt-in check", reached: (r) => r.stage !== "opt_in", dropped: (r) => r.stage === "opt_in", unit: "people" },
  { key: "device", name: "Has a device", reached: (r) => r.stage !== "opt_in" && r.stage !== "no_device", dropped: (r) => r.stage === "no_device", unit: "people" },
  { key: "quiet", name: "Quiet-hours policy", reached: sentRow, dropped: (r) => r.held_quiet, unit: "devices" },
  { key: "send", name: "Send", reached: sentRow, unit: "devices" },
  { key: "delivered", name: "Delivered", reached: delivered, dropped: (r) => sentRow(r) && !delivered(r) && r.status !== "pending", unit: "devices" },
  { key: "opened", name: "Opened", reached: (r) => !!r.opened_at, dropped: (r) => delivered(r) && !r.opened_at, unit: "devices" },
  { key: "clicked", name: "Clicked", reached: (r) => !!r.clicked_at, dropped: (r) => !!r.opened_at && !r.clicked_at, unit: "devices" },
  { key: "destination", name: "Destination reached", reached: (r) => !!r.destination_at, dropped: (r) => !!r.clicked_at && !r.destination_at, unit: "devices" },
  { key: "converted", name: "Business outcome", reached: (r) => !!r.converted_at, dropped: (r) => !!r.opened_at && !r.converted_at, unit: "devices" },
]

function dropReason(stage: string, r: Row): string {
  if (stage === "opt_in") return "Has not turned on offers"
  if (stage === "device") return "No iPhone app or browser registered"
  if (stage === "quiet") return "Held until 8 AM local time"
  if (stage === "delivered") return r.provider_reason ? `${r.provider_reason}${r.provider_status ? ` (HTTP ${r.provider_status})` : ""}` : r.platform === "web" && r.status === "sent" ? "Accepted, no receipt from the browser" : r.status
  if (stage === "opened") return "Not opened"
  if (stage === "clicked") return "Opened, did not go to the link"
  if (stage === "destination") return "Link tapped, page did not load"
  if (stage === "converted") return "No goal activity in the window"
  return ""
}

async function allRows(s: ReturnType<typeof db>, id: string): Promise<Row[]> {
  const out: Row[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await s.from("notification_deliveries").select(COLS).eq("campaign_id", id).range(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...((data ?? []) as Row[]))
    if (!data || data.length < 1000) return out
  }
}

function funnel(rows: Row[]) {
  const people = (f: (r: Row) => boolean) => new Set(rows.filter(f).map((r) => r.user_id)).size
  const devices = (f: (r: Row) => boolean) => rows.filter(f).length
  return STAGES.map((st) => ({
    key: st.key, name: st.name, unit: st.unit,
    count: st.unit === "people" ? people(st.reached) : devices(st.reached),
    dropped: st.dropped ? (st.unit === "people" ? people(st.dropped) : devices(st.dropped)) : 0,
  }))
}

function rates(rows: Row[]) {
  const sent = rows.filter(sentRow).length
  const d = rows.filter(delivered).length, o = rows.filter((r) => r.opened_at).length
  const c = rows.filter((r) => r.clicked_at).length, v = rows.filter((r) => r.converted_at).length
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : null)
  return { sent, delivered: d, opened: o, clicked: c, converted: v, delivery_rate: pct(d, sent), open_rate: pct(o, d), click_rate: pct(c, o), conversion_rate: pct(v, o) }
}

function bySegment(rows: Row[], dim: Dim) {
  const groups = new Map<string, Row[]>()
  for (const r of rows) {
    const k = (r[dim] as string | null) ?? "unknown"
    groups.set(k, [...(groups.get(k) ?? []), r])
  }
  return [...groups.entries()].map(([value, rs]) => ({ value, people: new Set(rs.map((r) => r.user_id)).size, ...rates(rs) }))
    .sort((a, b) => b.sent - a.sent || b.people - a.people)
}


type S = ReturnType<typeof db>
export class NotFound extends Error {}

export async function campaignAnalytics(s: S, id: string, q: URLSearchParams): Promise<Record<string, unknown>> {
  const { data: c } = await s.from("notification_campaigns").select("*").eq("id", id).maybeSingle()
  if (!c) throw new NotFound("Campaign not found")

  const delivery = q.get("delivery")
  if (delivery) {
    const { data: d } = await s.from("notification_deliveries").select("*").eq("id", delivery).eq("campaign_id", id).maybeSingle()
    if (!d) throw new NotFound("Delivery not found")
    const { data: events } = await s.from("notification_events").select("*").eq("delivery_id", delivery).order("at")
    const { data: p } = await s.from("profiles").select("full_name, name, email").eq("id", d.user_id).maybeSingle()
    return ({
      delivery: { ...d, endpoint: d.endpoint ? `${String(d.endpoint).slice(0, 24)}...` : null },
      person: { name: p?.full_name || p?.name || null, email: p?.email ?? null },
      events: events ?? [],
      actions: { retry: d.status === "failed" && !!d.endpoint, suppress: ["pending", "failed"].includes(d.status) },
    })
  }

  const rows = await allRows(s, id)
  const stageKey = q.get("stage"), by = q.get("by") as Dim | null
  if (stageKey && by && DIMS.includes(by)) {
    const st = STAGES.find((x) => x.key === stageKey)
    if (!st) throw new Error("Unknown stage")
    const groups = new Map<string, { reached: number; dropped: number }>()
    for (const r of rows) {
      const k = (r[by] as string | null) ?? "unknown"
      const g = groups.get(k) ?? { reached: 0, dropped: 0 }
      if (st.reached(r)) g.reached++
      if (st.dropped?.(r)) g.dropped++
      groups.set(k, g)
    }
    return ({ stage: st.key, by, rows: [...groups.entries()].map(([value, g]) => ({ value, ...g })).sort((a, b) => b.reached + b.dropped - a.reached - a.dropped) })
  }

  const listKey = q.get("list")
  if (listKey) {
    const st = STAGES.find((x) => x.key === listKey)
    if (!st) throw new Error("Unknown stage")
    const mode = q.get("mode") === "reached" ? "reached" : "dropped"
    const dim = q.get("dim") as Dim | null, value = q.get("value")
    let picked = rows.filter((r) => (mode === "reached" ? st.reached(r) : st.dropped?.(r)))
    if (dim && DIMS.includes(dim) && value) picked = picked.filter((r) => ((r[dim] as string | null) ?? "unknown") === value)
    const page = Math.max(0, Number(q.get("page") || 0)), size = 50
    const slice = picked.slice(page * size, page * size + size)
    const users = [...new Set(slice.map((r) => r.user_id))]
    const { data: ps } = users.length ? await s.from("profiles").select("id, full_name, name, email").in("id", users) : { data: [] as any[] }
    const tenants = [...new Set(slice.map((r) => r.tenant_id).filter(Boolean))] as string[]
    const { data: ts } = tenants.length ? await s.from("tenants").select("id, name").in("id", tenants) : { data: [] as any[] }
    const pn = new Map((ps ?? []).map((p: any) => [p.id, p])), tn = new Map((ts ?? []).map((t: any) => [t.id, t.name]))
    return ({
      stage: st.key, mode, total: picked.length, page,
      rows: slice.map((r) => ({
        delivery_id: r.id, person: (pn.get(r.user_id) as any)?.full_name || (pn.get(r.user_id) as any)?.name || (pn.get(r.user_id) as any)?.email || r.user_id.slice(0, 8),
        business: r.tenant_id ? tn.get(r.tenant_id) ?? null : null, trade: r.trade, geo: r.geo, device: r.device_label,
        status: r.status, reason: mode === "dropped" ? dropReason(st.key, r) : null, decision: r.decision, attempts: r.attempts,
      })),
    })
  }

  // Overview
  const { data: events } = await s.from("notification_events").select("type, at").eq("campaign_id", id).in("type", ["provider_accepted", "delivered", "opened", "clicked", "converted"]).order("at").limit(20000)
  const start = events?.[0]?.at ? new Date(events[0].at).getTime() : Date.now()
  const end = events?.length ? new Date(events[events.length - 1].at).getTime() : start
  const bucketMs = end - start > 2 * 86400_000 ? 6 * 3600_000 : end - start > 6 * 3600_000 ? 3600_000 : 15 * 60_000
  const series = new Map<number, Record<string, number>>()
  for (const e of events ?? []) {
    const b = Math.floor(new Date(e.at).getTime() / bucketMs) * bucketMs
    const m = series.get(b) ?? { sent: 0, delivered: 0, opened: 0, clicked: 0, converted: 0 }
    const k = e.type === "provider_accepted" ? "sent" : e.type
    m[k] = (m[k] ?? 0) + 1
    series.set(b, m)
  }
  const r = rates(rows)
  const sendAttempts = (await s.from("notification_events").select("id", { count: "exact", head: true }).eq("campaign_id", id).eq("type", "send_attempt")).count ?? 0
  const providerCost = sendAttempts * Number(c.cost_per_send_usd || 0), offerCost = r.converted * Number(c.offer_cost_usd || 0)
  const total = providerCost + offerCost
  const per = (n: number) => (n ? Math.round((total / n) * 10000) / 10000 : null)
  const since = new Date(Date.now() - 30 * 86400_000).toISOString()
  const { data: peers } = await s.from("notification_campaigns").select("id").eq("kind", c.kind).neq("id", id).gte("send_at", since).in("status", ["sent", "sending"]).limit(50)
  let benchmark = null
  if (peers?.length) {
    const peerRows: Row[] = []
    for (const p of peers) peerRows.push(...(await allRows(s, p.id)))
    benchmark = { kind: c.kind, campaigns: peers.length, ...rates(peerRows) }
  }
  const { data: audit } = await s.from("notification_events").select("type, at, actor, detail").eq("campaign_id", id).in("type", ["created", "test_sent", "approved", "scheduled", "cancelled", "audience_resolved"]).order("at")
  return ({
    campaign: c,
    pipeline: funnel(rows),
    kpis: { ...r, unsubscribed: rows.filter((x) => x.unsubscribed_at).length, complaints: rows.filter((x) => x.complained_at).length,
            people_sent: new Set(rows.filter(sentRow).map((x) => x.user_id)).size, pending: rows.filter((x) => x.status === "pending").length },
    series: { bucket_minutes: bucketMs / 60_000, points: [...series.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t: new Date(t).toISOString(), ...v })) },
    cost: { send_attempts: sendAttempts, cost_per_send_usd: Number(c.cost_per_send_usd || 0), provider_usd: providerCost, offer_usd: offerCost, total_usd: total,
            per_delivered: per(r.delivered), per_opened: per(r.opened), per_converted: per(r.converted) },
    segments: Object.fromEntries(DIMS.map((d) => [d, bySegment(rows.filter((x) => x.status !== "suppressed"), d)])),
    benchmark,
    audit: audit ?? [],
  })}

export async function deliveryAction(s: S, id: string, action: string, delivery_id: string, actor: string): Promise<{ ok: boolean; error?: string }> {
  const { data: d } = await s.from("notification_deliveries").select("id, user_id, status, decision, endpoint").eq("id", delivery_id).eq("campaign_id", id).maybeSingle()
  if (!d) return { ok: false, error: "Delivery not found" }
  if (action === "retry") {
    if (!(d.status === "failed" && d.endpoint)) return { ok: false, error: "Only a temporary failure with a registered device can be retried" }
    await s.from("notification_deliveries").update({ status: "pending", due_at: new Date().toISOString(), decision: "retry" }).eq("id", d.id)
    await logEvents(s, [{ campaign_id: id, delivery_id: d.id, user_id: d.user_id, type: "retried_manually", decision: "retry", actor }])
    return { ok: true }
  }
  if (action === "suppress") {
    if (!["pending", "failed"].includes(d.status)) return { ok: false, error: "Only pending or failed deliveries can be suppressed" }
    await s.from("notification_deliveries").update({ status: "suppressed", stage: "manual", decision: "suppress" }).eq("id", d.id)
    await logEvents(s, [{ campaign_id: id, delivery_id: d.id, user_id: d.user_id, type: "suppressed", decision: "suppress", actor }])
    return { ok: true }
  }
  return { ok: false, error: "Unknown action" }
}
