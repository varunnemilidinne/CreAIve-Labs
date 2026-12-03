import { NextRequest, NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { sendDetailed } from "@/lib/push"
import {
  db, preview, expandCampaign, dispatch, validAudience, audienceLabel, logEvents, LIMITS,
  type Audience, type Channel, type Kind,
} from "@/lib/notifications"

export const dynamic = "force-dynamic"
export const maxDuration = 60

const missingTables = (msg: string) => /notification_(campaigns|deliveries|prefs)/.test(msg) && /(does not exist|schema cache|Could not find)/i.test(msg)

async function headCount(q: PromiseLike<{ count: number | null; error: any }>) {
  const r = await q
  if (r.error) throw new Error(r.error.message)
  return r.count ?? 0
}

// Stats, trades, businesses and send history for /dashboard/notifications.
export async function GET(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const s = db()
  try {
    const since = new Date(Date.now() - 30 * 86400_000).toISOString()
    const [iphones, browsers, optedIn, sent30, opened30] = await Promise.all([
      headCount(s.from("push_subscriptions").select("endpoint", { count: "exact", head: true }).like("endpoint", "apns:%")),
      headCount(s.from("push_subscriptions").select("endpoint", { count: "exact", head: true }).not("endpoint", "like", "apns:%")),
      headCount(s.from("notification_prefs").select("user_id", { count: "exact", head: true }).eq("promotions", true)),
      headCount(s.from("notification_deliveries").select("id", { count: "exact", head: true }).eq("status", "sent").gte("sent_at", since)),
      headCount(s.from("notification_deliveries").select("id", { count: "exact", head: true }).not("opened_at", "is", null).gte("sent_at", since)),
    ])
    const { data: tenants } = await s.from("tenants").select("id, name, business_type").order("name").limit(2000)
    const trades: Record<string, number> = {}
    tenants?.forEach((t) => { if (t.business_type) trades[t.business_type] = (trades[t.business_type] ?? 0) + 1 })
    const { data: history, error } = await s.from("notification_campaigns").select("*").order("send_at", { ascending: false }).limit(100)
    if (error) throw new Error(error.message)
    return NextResponse.json({
      stats: { iphones, browsers, opted_in: optedIn, sent_30d: sent30, opened_30d: opened30, open_rate_30d: sent30 ? opened30 / sent30 : null },
      trades: Object.entries(trades).sort((a, b) => b[1] - a[1]).map(([trade, businesses]) => ({ trade, businesses })),
      businesses: (tenants ?? []).map((t) => ({ id: t.id, name: t.name, trade: t.business_type })),
      history: (history ?? []).filter((c: any) => c.status !== "draft" && !(c.status === "cancelled" && !c.approved_at && !c.expanded_at)),
      limits: LIMITS,
    })
  } catch (e: any) {
    const msg = e?.message ?? "Failed"
    if (missingTables(msg)) return NextResponse.json({ error: "Notification tables are not created yet. Run sql/migration_notifications.sql (the Notifications dispatch workflow applies it).", setup: true }, { status: 503 })
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

type Goal = { type: "destination" | "tenant_activity"; window_hours: number }
type Body = {
  action: "preview" | "draft" | "test" | "approve" | "send" | "cancel"
  kind?: Kind; audience?: Audience; channels?: Channel[]
  title?: string; body?: string; url?: string | null; send_at?: string | null; id?: string
  goal?: Goal; offer_cost_usd?: number; skip_test_reason?: string
}

function checkMessage(b: Body): string | null {
  if (b.kind !== "service" && b.kind !== "promotion") return "Choose a type"
  if (!validAudience(b.audience)) return "Choose an audience"
  if (!Array.isArray(b.channels) || !b.channels.length || b.channels.some((c) => c !== "ios" && c !== "web")) return "Choose at least one channel"
  const title = (b.title ?? "").trim(), body = (b.body ?? "").trim()
  if (!title || title.length > LIMITS.title) return `Title must be 1 to ${LIMITS.title} characters`
  if (!body || body.length > LIMITS.body) return `Message must be 1 to ${LIMITS.body} characters`
  if (b.url && !/^\/[A-Za-z0-9/_\-?=&.%]*$/.test(b.url)) return "The page must be a path inside the app, starting with /"
  return null
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const b = (await req.json().catch(() => ({}))) as Body
  const s = db()
  try {
    if (b.action === "cancel") {
      if (!b.id) return NextResponse.json({ error: "id required" }, { status: 400 })
      const { data, error } = await s.from("notification_campaigns").update({ status: "cancelled", finished_at: new Date().toISOString() }).eq("id", b.id).in("status", ["draft", "scheduled", "sending"]).select("id")
      if (error) throw new Error(error.message)
      await s.from("notification_deliveries").update({ status: "cancelled" }).eq("campaign_id", b.id).eq("status", "pending")
      if (data?.length) await logEvents(s, [{ campaign_id: b.id, type: "cancelled", actor: auth.email }])
      return NextResponse.json({ ok: true, cancelled: data?.length ?? 0 })
    }

    // Test, approve and send act on an existing draft.
    if ((b.action === "test" || b.action === "approve" || b.action === "send") && b.id) {
      const { data: c } = await s.from("notification_campaigns").select("*").eq("id", b.id).maybeSingle()
      if (!c) return NextResponse.json({ error: "Campaign not found" }, { status: 404 })

      if (b.action === "test") {
        const { data: subs } = await s.from("push_subscriptions").select("endpoint, keys, device_label").eq("user_id", auth.userId)
        const results = []
        for (const x of subs ?? []) {
          const r = await sendDetailed(x.endpoint, x.keys, { title: `[Test] ${c.title}`, body: c.body, url: c.url ?? undefined, tag: "admin-test", k: c.kind })
          results.push({ device: x.device_label ?? (x.endpoint.startsWith("apns:") ? "iPhone" : "Web browser"), result: r.result, http_status: r.httpStatus, reason: r.reason })
        }
        const test_result = { devices: results.length, accepted: results.filter((r) => r.result === "sent").length, results }
        await s.from("notification_campaigns").update({ test_sent_at: new Date().toISOString(), test_result }).eq("id", c.id)
        await logEvents(s, [{ campaign_id: c.id, type: "test_sent", actor: auth.email, detail: test_result }])
        return NextResponse.json({ ok: true, test_result, note: results.length ? undefined : "No device is registered for your login. Sign in on the iPhone app or allow notifications in this browser first." })
      }

      if (b.action === "approve") {
        if (c.status !== "draft") return NextResponse.json({ error: "Only a draft can be approved" }, { status: 400 })
        const skip = (b.skip_test_reason ?? "").trim()
        if (!c.test_sent_at && skip.length < 5) return NextResponse.json({ error: "Send a test first, or give a reason for skipping it" }, { status: 400 })
        await s.from("notification_campaigns").update({ approved_at: new Date().toISOString(), approved_by: auth.userId, approved_by_email: auth.email }).eq("id", c.id)
        await logEvents(s, [{ campaign_id: c.id, type: "approved", actor: auth.email, detail: skip ? { skipped_test: skip } : {} }])
        return NextResponse.json({ ok: true })
      }

      // send
      if (c.status !== "draft") return NextResponse.json({ error: "This campaign was already sent or cancelled" }, { status: 400 })
      if (!c.approved_at) return NextResponse.json({ error: "Approve the campaign before sending" }, { status: 400 })
      const sendAt = b.send_at ? new Date(b.send_at) : new Date()
      if (Number.isNaN(sendAt.getTime())) return NextResponse.json({ error: "Invalid schedule time" }, { status: 400 })
      const later = sendAt.getTime() > Date.now() + 60_000
      const { data: sc, error } = await s.from("notification_campaigns").update({ status: "scheduled", send_at: sendAt.toISOString() }).eq("id", c.id).eq("status", "draft").select("*").single()
      if (error) throw new Error(error.message)
      await logEvents(s, [{ campaign_id: c.id, type: "scheduled", actor: auth.email, detail: { send_at: sendAt.toISOString() } }])
      if (later) return NextResponse.json({ ok: true, scheduled: true, campaign: sc })
      await expandCampaign(s, sc)
      const result = await dispatch(40_000)
      const { data: fresh } = await s.from("notification_campaigns").select("*").eq("id", c.id).single()
      return NextResponse.json({ ok: true, scheduled: false, campaign: fresh, dispatch: result })
    }

    const problem = checkMessage(b)
    if (problem) return NextResponse.json({ error: problem }, { status: 400 })
    const msg = { title: b.title!.trim(), body: b.body!.trim(), url: b.url || undefined }

    if (b.action === "preview") return NextResponse.json(await preview(s, b.audience!, b.kind!, b.channels!))

    if (b.action === "draft") {
      let tenantName: string | undefined
      if (b.audience!.type === "business") {
        const { data } = await s.from("tenants").select("name").eq("id", (b.audience as any).tenant_id).maybeSingle()
        tenantName = data?.name
      }
      const goal: Goal = b.goal?.type === "tenant_activity" ? { type: "tenant_activity", window_hours: Math.min(Math.max(b.goal.window_hours || 72, 1), 336) }
        : { type: "destination", window_hours: Math.min(Math.max(b.goal?.window_hours || 72, 1), 336) }
      const { data: c, error } = await s.from("notification_campaigns").insert({
        created_by: auth.userId, created_by_email: auth.email,
        kind: b.kind, audience: { ...b.audience, label: audienceLabel(b.audience!, tenantName) }, channels: b.channels,
        title: msg.title, body: msg.body, url: msg.url ?? null, send_at: new Date().toISOString(), status: "draft", goal,
        offer_cost_usd: Math.max(0, Number(b.offer_cost_usd) || 0),
      }).select("*").single()
      if (error) throw new Error(error.message)
      await logEvents(s, [{ campaign_id: c.id, type: "created", actor: auth.email }])
      return NextResponse.json({ ok: true, campaign: c })
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 })
  } catch (e: any) {
    const msg = e?.message ?? "Failed"
    if (missingTables(msg)) return NextResponse.json({ error: "Notification tables are not created yet.", setup: true }, { status: 503 })
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
