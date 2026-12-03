import { NextRequest, NextResponse } from "next/server"
import { db, logEvents, refreshCounts } from "@/lib/notifications"

export const dynamic = "force-dynamic"

// A tap on an admin notification. The delivery id (random UUID) is the only
// input; it can mark that one delivery opened and nothing else.
export async function POST(req: NextRequest) {
  const { d } = await req.json().catch(() => ({}))
  if (typeof d !== "string" || !/^[0-9a-f-]{36}$/i.test(d)) return NextResponse.json({ ok: false }, { status: 400 })
  const s = db()
  const { data } = await s.from("notification_deliveries").update({ opened_at: new Date().toISOString() }).eq("id", d).is("opened_at", null).select("campaign_id, user_id")
  if (data?.[0]?.campaign_id) {
    await logEvents(s, [{ campaign_id: data[0].campaign_id, delivery_id: d, user_id: data[0].user_id, type: "opened", actor: "recipient" }])
    await refreshCounts(s, data[0].campaign_id)
  }
  return NextResponse.json({ ok: true })
}
