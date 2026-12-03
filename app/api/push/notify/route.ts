import { NextRequest, NextResponse } from "next/server"
import { sendToUsers } from "@/lib/push"

export const dynamic = "force-dynamic"

// Internal-only: server routes call this with the cron secret.
export async function POST(req: NextRequest) {
  try {
    const auth = req.headers.get("authorization")
    if (!auth || auth !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    const { userId, title, body, tag, url } = await req.json()
    if (!userId) return NextResponse.json({ error: "userId required" }, { status: 400 })
    const sent = await sendToUsers([userId], {
      title: title || "New Job Assigned",
      body: body || "You have a new job.",
      tag: tag || "job",
      url,
    })
    return NextResponse.json({ sent })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
