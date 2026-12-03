import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"
import { canSend, appendStop } from "@/lib/sms-guard"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

function dateFilters(filter: string) {
  const now = new Date()
  const sixWeeksAgo = new Date(now.getTime() - 42 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
  const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
  return { sixWeeksAgo, twoWeeksAgo }
}

export async function sendCampaignNow(tenantId: string, message: string, filter: string) {
  const { sixWeeksAgo, twoWeeksAgo } = dateFilters(filter)

  let query = supabase
    .from("customer_profiles")
    .select("id, name, phone, visit_count, last_call_date")
    .eq("tenant_id", tenantId)
    .not("phone", "is", null)

  if (filter === "inactive") query = query.lt("last_call_date", sixWeeksAgo)
  else if (filter === "vip") query = query.gte("visit_count", 3)
  else if (filter === "recent") query = query.gte("last_call_date", twoWeeksAgo)

  const { data: customers, error } = await query.limit(500)
  if (error || !customers?.length) return { sent: 0, failed: 0, total: 0 }

  let sent = 0, failed = 0
  for (const customer of customers) {
    const guard = await canSend(customer.phone)
    if (!guard.ok) { failed++; continue }
    try {
      const personalizedMsg = appendStop(message.replace("{name}", customer.name?.split(" ")[0] || "there"))
      await twilioClient.messages.create({
        body: personalizedMsg,
        from: process.env.TWILIO_PHONE_NUMBER!,
        to: customer.phone,
      })
      sent++
    } catch { failed++ }
  }
  return { sent, failed, total: customers.length }
}

// POST — create campaign (send now, schedule once, or automate recurring)
export async function POST(req: NextRequest) {
  try {
    const { tenantId, message, filter, mode, scheduledAt, recurring, recurringDay, recurringTime } = await req.json()
    if (!tenantId || !message) return NextResponse.json({ error: "tenantId and message required" }, { status: 400 })
    const auth = await requireAuth(req)
    if (!auth?.tenantId || auth.tenantId !== tenantId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    // mode: "now" | "scheduled" | "recurring"

    if (mode === "now") {
      const result = await sendCampaignNow(tenantId, message, filter)
      await supabase.from("sms_campaigns").insert({
        tenant_id: tenantId, message, filter,
        recipients: result.total, sent: result.sent, failed: result.failed,
        status: "sent", mode: "now", sent_at: new Date().toISOString(),
      })
      return NextResponse.json(result)
    }

    if (mode === "scheduled") {
      // Save as pending, cron will fire it
      const { data, error } = await supabase.from("sms_campaigns").insert({
        tenant_id: tenantId, message, filter,
        status: "pending", mode: "scheduled",
        scheduled_at: scheduledAt,
      }).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ scheduled: true, campaign: data })
    }

    if (mode === "recurring") {
      // recurring: "daily" | "weekly" | "monthly"
      // recurringDay: 0-6 (for weekly), 1-31 (for monthly)
      // recurringTime: "09:00" HH:MM UTC
      const nextRun = computeNextRun(recurring, recurringDay, recurringTime)
      const { data, error } = await supabase.from("sms_campaigns").insert({
        tenant_id: tenantId, message, filter,
        status: "active", mode: "recurring",
        recurring, recurring_day: recurringDay,
        recurring_time: recurringTime,
        next_run_at: nextRun,
      }).select().single()
      if (error) return NextResponse.json({ error: error.message }, { status: 500 })
      return NextResponse.json({ automated: true, campaign: data })
    }

    return NextResponse.json({ error: "Invalid mode" }, { status: 400 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// GET — fetch all campaigns for tenant (history + scheduled + recurring)
export async function GET(req: NextRequest) {
  const tenantId = req.nextUrl.searchParams.get("tenantId")
  if (!tenantId) return NextResponse.json({ campaigns: [] })
  const auth = await requireAuth(req)
  if (!auth?.tenantId || auth.tenantId !== tenantId) {
    return NextResponse.json({ campaigns: [] })
  }

  const { data } = await supabase
    .from("sms_campaigns")
    .select("*")
    .eq("tenant_id", tenantId)
    .order("created_at", { ascending: false })
    .limit(50)

  return NextResponse.json({ campaigns: data ?? [] })
}

function computeNextRun(recurring: string, recurringDay: number, recurringTime: string): string {
  const [h, m] = (recurringTime ?? "09:00").split(":").map(Number)
  const now = new Date()
  const next = new Date(now)
  next.setUTCHours(h, m, 0, 0)

  if (recurring === "daily") {
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1)
  } else if (recurring === "weekly") {
    // recurringDay 0=Sun…6=Sat
    const day = recurringDay ?? 1
    const diff = (day - now.getUTCDay() + 7) % 7
    next.setUTCDate(now.getUTCDate() + (diff === 0 && next <= now ? 7 : diff))
  } else if (recurring === "monthly") {
    next.setUTCDate(recurringDay ?? 1)
    if (next <= now) {
      next.setUTCMonth(next.getUTCMonth() + 1)
      next.setUTCDate(recurringDay ?? 1)
    }
  }

  return next.toISOString()
}
