import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

export const dynamic = "force-dynamic"

function getAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

async function sendPush(userId: string, title: string, body: string) {
  try {
    await fetch(`${process.env.NEXT_PUBLIC_APP_URL ?? "https://creaivelabs-app.vercel.app"}/api/push/notify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${process.env.CRON_SECRET}` },
      body: JSON.stringify({ userId, title, body, tag: "overdue-job" }),
    })
  } catch {}
}

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization")
  if (!auth || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const supabase = getAdmin()

  // Current time in HH:MM format (UTC — Vercel runs in UTC)
  const now = new Date()
  const todayStr = now.toISOString().split("T")[0]
  const nowTime = `${String(now.getUTCHours()).padStart(2, "0")}:${String(now.getUTCMinutes()).padStart(2, "0")}`

  let totalUpdated = 0

  for (const table of ["landscaping_projects", "contractor_jobs"] as const) {
    // Find scheduled jobs for today where time has passed and not started
    const { data: overdue } = await supabase
      .from(table)
      .select("id, title, crew_member_id, crew_id, scheduled_time")
      .eq("scheduled_date", todayStr)
      .eq("status", "scheduled")
      .not("scheduled_time", "is", null)
      .lt("scheduled_time", nowTime)

    if (!overdue || overdue.length === 0) continue

    const ids = overdue.map(j => j.id)

    // Mark as overdue
    await supabase.from(table).update({ status: "overdue" }).in("id", ids)
    totalUpdated += ids.length

    // Notify each crew member
    for (const job of overdue) {
      const crewId = job.crew_member_id ?? job.crew_id
      if (!crewId) continue
      await sendPush(
        crewId,
        "Job Overdue ",
        `${job.title} was scheduled at ${job.scheduled_time?.slice(0, 5)} and hasn't been started.`
      )
    }
  }

  return NextResponse.json({ ok: true, updated: totalUpdated, checkedAt: now.toISOString() })
}
