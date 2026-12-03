import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// Vercel cron — runs daily at 9am UTC
// Triggers: predict-intervals → proactive-outreach for all business types
// Also: recurring job creation safety check + equipment maintenance reminders
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization")
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
  const businessTypes = ["grooming", "restaurant", "landscaping", "contractor"]
  const results: Record<string, any> = {}

  for (const biz of businessTypes) {
    try {
      const pred = await fetch(`${base}/api/brain/predict-intervals`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ businessType: biz, secretKey: process.env.CRON_SECRET }),
      })
      const predData = await pred.json()

      const out = await fetch(`${base}/api/brain/proactive-outreach`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ businessType: biz, secretKey: process.env.CRON_SECRET }),
      })
      const outData = await out.json()

      results[biz] = { predicted: predData.updated, outreach: outData.sent }
    } catch (e: any) {
      results[biz] = { error: e.message }
    }
  }

  //  Landscaping: recurring job creation safety net 
  try {
    const today = new Date().toISOString().split("T")[0]
    const in7 = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]

    // Find recurring jobs in the next 7 days window that have no future instance yet
    const { data: recurJobs } = await supabase
      .from("landscaping_projects")
      .select("*")
      .not("recurrence_type", "is", null)
      .neq("status", "cancelled")
      .gte("scheduled_date", today)
      .lte("scheduled_date", in7)

    let created = 0
    for (const job of recurJobs ?? []) {
      const base2 = new Date(job.scheduled_date)
      let nextDate: Date
      if (job.recurrence_type === "weekly") nextDate = new Date(base2.getTime() + 7 * 86400000)
      else if (job.recurrence_type === "biweekly") nextDate = new Date(base2.getTime() + 14 * 86400000)
      else { nextDate = new Date(base2); nextDate.setMonth(nextDate.getMonth() + 1) }
      const nextStr = nextDate.toISOString().split("T")[0]

      const { count } = await supabase
        .from("landscaping_projects")
        .select("id", { count: "exact", head: true })
        .eq("parent_job_id", job.id)
        .eq("scheduled_date", nextStr)

      if ((count ?? 0) === 0) {
        await supabase.from("landscaping_projects").insert({
          user_id: job.user_id, title: job.title, client_name: job.client_name,
          client_phone: job.client_phone, service_type: job.service_type,
          address: job.address, scheduled_date: nextStr, scheduled_time: job.scheduled_time,
          duration_minutes: job.duration_minutes, crew_member_id: job.crew_member_id,
          job_value: job.job_value, recurrence_type: job.recurrence_type,
          recurrence_day: job.recurrence_day, parent_job_id: job.id, status: "scheduled",
        })
        created++
      }
    }
    results.recurring_jobs_created = created
  } catch (e: any) {
    results.recurring_error = e.message
  }

  //  Equipment maintenance reminders 
  try {
    const in7 = new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]
    const today = new Date().toISOString().split("T")[0]

    const { data: dueEquip } = await supabase
      .from("landscaping_equipment")
      .select("*, tenants:tenant_id(phone)")
      .lte("next_service_date", in7)
      .gte("next_service_date", today)

    if (dueEquip && dueEquip.length > 0 && process.env.TWILIO_ACCOUNT_SID) {
      const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
      const byTenant: Record<string, typeof dueEquip> = {}
      for (const eq of dueEquip) {
        const tid = eq.tenant_id
        if (!byTenant[tid]) byTenant[tid] = []
        byTenant[tid].push(eq)
      }
      for (const [, items] of Object.entries(byTenant)) {
        const phone = (items[0] as any).tenants?.phone
        if (!phone) continue
        const names = items.map((e: any) => e.name).join(", ")
        await tw.messages.create({
          body: `LawnAI Equipment Reminder: ${names} ${items.length === 1 ? "is" : "are"} due for service. Log it at app.creaivelabs.com`,
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: phone,
        }).catch(() => {})
      }
      results.equipment_reminders = dueEquip.length
    }
  } catch (e: any) {
    results.equipment_reminder_error = e.message
  }

  //  Gym member retention: SMS members who haven't checked in for 7+ days 
  try {
    if (process.env.TWILIO_ACCOUNT_SID) {
      const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
      const sevenDaysAgo = new Date(Date.now() - 7 * 864e5).toISOString()
      // Get all active gym members
      const { data: gymMembers } = await supabase
        .from("gym_members")
        .select("id, name, phone, tenant_id")
        .eq("status", "active")
        .neq("phone", "")
      for (const member of gymMembers ?? []) {
        // Check last attendance
        const { data: lastVisit } = await supabase
          .from("gym_attendance")
          .select("check_in_at")
          .eq("member_id", member.id)
          .order("check_in_at", { ascending: false })
          .limit(1)
          .single()
        const lastVisitDate = lastVisit?.check_in_at
        const noRecentVisit = !lastVisitDate || lastVisitDate < sevenDaysAgo
        if (noRecentVisit && member.phone) {
          await tw.messages.create({
            body: `Hey ${member.name}! We miss you at the gym. Come in this week — your fitness goals are waiting!  Reply STOP to unsubscribe.`,
            from: process.env.TWILIO_PHONE_NUMBER!,
            to: member.phone,
          }).catch(() => {})
        }
      }
      results.gym_retention_sms = (gymMembers ?? []).length
    }
  } catch (e: any) {
    results.gym_retention_error = e.message
  }

  //  Auto-trigger queued business builds 
  try {
    const { data: queuedBuilds } = await supabase
      .from("business_build_queue")
      .select("id,business_type,business_name,business_description,tenant_id")
      .eq("status", "queued")
      .limit(2) // process max 2 per cron run to avoid timeout

    for (const build of queuedBuilds ?? []) {
      fetch(`${base}/api/build-business`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`, "Content-Type": "application/json", "x-build-secret": process.env.CRON_SECRET! },
        body: JSON.stringify({
          buildId: build.id,
          businessType: build.business_type,
          businessName: build.business_name,
          description: build.business_description ?? "",
        }),
      }).catch(() => {})
    }
    results.builds_triggered = queuedBuilds?.length ?? 0
  } catch (e: any) {
    results.build_trigger_error = e.message
  }

  return NextResponse.json({ ok: true, results, ran: new Date().toISOString() })
}
