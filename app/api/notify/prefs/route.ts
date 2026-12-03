import { NextRequest, NextResponse } from "next/server"
import { db, logEvents } from "@/lib/notifications"

export const dynamic = "force-dynamic"

async function user(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "").trim()
  if (!token) return null
  const { data } = await db().auth.getUser(token)
  return data.user ?? null
}

const validTz = (tz: unknown) => {
  if (typeof tz !== "string" || tz.length > 64) return false
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true } catch { return false }
}

export async function GET(req: NextRequest) {
  const u = await user(req)
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const s = db()
  const { data } = await s.from("notification_prefs").select("promotions, tz").eq("user_id", u.id).maybeSingle()
  const { count } = await s.from("push_subscriptions").select("endpoint", { count: "exact", head: true }).eq("user_id", u.id)
  return NextResponse.json({ promotions: data?.promotions ?? false, tz: data?.tz ?? null, devices: count ?? 0 })
}

export async function POST(req: NextRequest) {
  const u = await user(req)
  if (!u) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const b = await req.json().catch(() => ({}))
  const patch: Record<string, unknown> = { user_id: u.id, updated_at: new Date().toISOString() }
  const s = db()
  if (typeof b.promotions === "boolean") {
    patch.promotions = b.promotions
    patch.promotions_updated_at = new Date().toISOString()
    if (!b.promotions) {   // turning offers off within 7 days of a promotion counts as that campaign's unsubscribe
      const { data: prev } = await s.from("notification_prefs").select("promotions").eq("user_id", u.id).maybeSingle()
      if (prev?.promotions) {
        const since = new Date(Date.now() - 7 * 86400_000).toISOString()
        const { data: last } = await s.from("notification_deliveries").select("id, campaign_id, notification_campaigns!inner(kind)")
          .eq("user_id", u.id).eq("status", "sent").gte("sent_at", since).eq("notification_campaigns.kind", "promotion")
          .order("sent_at", { ascending: false }).limit(1)
        const d = last?.[0]
        if (d) {
          await s.from("notification_deliveries").update({ unsubscribed_at: new Date().toISOString() }).eq("id", d.id).is("unsubscribed_at", null)
          await logEvents(s, [{ campaign_id: d.campaign_id, delivery_id: d.id, user_id: u.id, type: "unsubscribed", actor: "recipient" }])
        }
      }
    }
  }
  if (validTz(b.tz)) patch.tz = b.tz
  const { error } = await s.from("notification_prefs").upsert(patch, { onConflict: "user_id" })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
