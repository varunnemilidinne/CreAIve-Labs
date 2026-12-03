import { NextRequest, NextResponse } from "next/server"
import { db, logEvents, refreshCounts } from "@/lib/notifications"

export const dynamic = "force-dynamic"

// Outcome signals for one delivery, sent by the service worker, the iOS app and the landing page.
// The delivery id (random UUID) is the only input; each signal is recorded once.
const FIELDS = { delivered: "delivered_at", clicked: "clicked_at", destination: "destination_at", complaint: "complained_at" } as const
const EVENT = { delivered: "delivered", clicked: "clicked", destination: "destination_reached", complaint: "complaint" } as const

export async function POST(req: NextRequest) {
  const { d, type } = await req.json().catch(() => ({}))
  if (typeof d !== "string" || !/^[0-9a-f-]{36}$/i.test(d) || !(type in FIELDS)) return NextResponse.json({ ok: false }, { status: 400 })
  const t = type as keyof typeof FIELDS
  const s = db()
  const now = new Date().toISOString()
  const { data } = await s.from("notification_deliveries").update({ [FIELDS[t]]: now }).eq("id", d).is(FIELDS[t], null).select("campaign_id, user_id")
  const row = data?.[0]
  if (!row) return NextResponse.json({ ok: true, duplicate: true })
  await logEvents(s, [{ campaign_id: row.campaign_id, delivery_id: d, user_id: row.user_id, type: EVENT[t], actor: t === "complaint" ? "recipient" : "system" }])
  if (t === "complaint") {   // "Stop offers" from a promotion: honour it immediately
    await s.from("notification_prefs").upsert({ user_id: row.user_id, promotions: false, promotions_updated_at: now, updated_at: now }, { onConflict: "user_id" })
  }
  if (t === "delivered") await refreshCounts(s, row.campaign_id)
  return NextResponse.json({ ok: true })
}
