import { NextRequest, NextResponse } from "next/server"
import { requireAdmin } from "@/lib/admin-auth"
import { db } from "@/lib/notifications"
import { campaignAnalytics, deliveryAction, NotFound } from "@/lib/notification-analytics"

export const dynamic = "force-dynamic"

//   GET  ?                                              overview
//   GET  ?stage=<key>&by=<trade|platform|geo|role>       one stage broken down by segment
//   GET  ?list=<key>&mode=<dropped|reached>&dim=&value=  people and devices at a stage
//   GET  ?delivery=<id>                                  provider trace for one delivery
//   POST {action: "retry" | "suppress", delivery_id}
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const { id } = await params
  try {
    return NextResponse.json(await campaignAnalytics(db(), id, req.nextUrl.searchParams))
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed"
    return NextResponse.json({ error: msg }, { status: e instanceof NotFound ? 404 : msg === "Unknown stage" ? 400 : 500 })
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req)
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status })
  const { id } = await params
  const { action, delivery_id } = await req.json().catch(() => ({}))
  if (typeof delivery_id !== "string") return NextResponse.json({ error: "delivery_id required" }, { status: 400 })
  const r = await deliveryAction(db(), id, String(action), delivery_id, auth.email ?? "admin")
  return NextResponse.json(r, { status: r.ok ? 200 : r.error === "Delivery not found" ? 404 : 400 })
}
