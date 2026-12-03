import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { sendCampaignNow } from "@/app/api/sms-campaign/route"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// Runs every hour via Vercel cron — fires scheduled and recurring campaigns due now
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization")
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const now = new Date().toISOString()
  const fired: string[] = []

  // --- One-time scheduled campaigns ---
  const { data: scheduled } = await supabase
    .from("sms_campaigns")
    .select("*")
    .eq("status", "pending")
    .eq("mode", "scheduled")
    .lte("scheduled_at", now)

  for (const campaign of scheduled ?? []) {
    const result = await sendCampaignNow(campaign.tenant_id, campaign.message, campaign.filter)
    await supabase.from("sms_campaigns").update({
      status: "sent",
      sent: result.sent,
      failed: result.failed,
      recipients: result.total,
      sent_at: new Date().toISOString(),
    }).eq("id", campaign.id)
    fired.push(`scheduled:${campaign.id}`)
  }

  // --- Recurring automations ---
  const { data: recurring } = await supabase
    .from("sms_campaigns")
    .select("*")
    .eq("status", "active")
    .eq("mode", "recurring")
    .lte("next_run_at", now)

  for (const campaign of recurring ?? []) {
    const result = await sendCampaignNow(campaign.tenant_id, campaign.message, campaign.filter)

    // Compute next run
    const nextRun = computeNextRun(campaign.recurring, campaign.recurring_day, campaign.recurring_time)

    await supabase.from("sms_campaigns").update({
      last_run_at: new Date().toISOString(),
      next_run_at: nextRun,
      sent: result.sent,
      failed: result.failed,
      recipients: result.total,
    }).eq("id", campaign.id)

    // Log a history record for this firing
    await supabase.from("sms_campaigns").insert({
      tenant_id: campaign.tenant_id,
      message: campaign.message,
      filter: campaign.filter,
      status: "sent",
      mode: "recurring_run",
      sent: result.sent,
      failed: result.failed,
      recipients: result.total,
      sent_at: new Date().toISOString(),
    })

    fired.push(`recurring:${campaign.id}`)
  }

  return NextResponse.json({ fired, count: fired.length })
}

function computeNextRun(recurring: string, recurringDay: number, recurringTime: string): string {
  const [h, m] = (recurringTime ?? "09:00").split(":").map(Number)
  const now = new Date()
  const next = new Date(now)
  next.setUTCHours(h, m, 0, 0)

  if (recurring === "daily") {
    next.setUTCDate(next.getUTCDate() + 1)
  } else if (recurring === "weekly") {
    next.setUTCDate(now.getUTCDate() + 7)
  } else if (recurring === "monthly") {
    next.setUTCMonth(next.getUTCMonth() + 1)
    next.setUTCDate(recurringDay ?? 1)
  }

  return next.toISOString()
}
