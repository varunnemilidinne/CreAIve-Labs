import { NextRequest, NextResponse } from "next/server"
import { dispatch, dispatchToken } from "@/lib/notifications"

export const dynamic = "force-dynamic"
export const maxDuration = 60

// Sends scheduled campaigns and deliveries held for quiet hours.
// Called every 10 minutes by .github/workflows/notify-dispatch.yml.
async function handle(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "").trim() || ""
  const cron = process.env.CRON_SECRET?.trim()
  const expected = dispatchToken()
  const shared = process.env.NOTIFY_DISPATCH_SECRET?.trim()
  if (!token || !((shared && token === shared) || (expected && token === expected) || (cron && token === cron))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    return NextResponse.json({ ok: true, ...(await dispatch(45_000)) })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "Failed" }, { status: 500 })
  }
}

export const GET = handle
export const POST = handle
