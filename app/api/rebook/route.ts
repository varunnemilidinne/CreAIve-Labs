import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"
import { canSend, appendStop } from "@/lib/sms-guard"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const tw = twilio(
  process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000",
  process.env.TWILIO_AUTH_TOKEN || "placeholder-token"
)

// ── Per-vertical rebook configuration ────────────────────────────────────────
// Each business type has its own timing, seasonality rules, and message.
// null = never rebook this type (project-based or organic-visit businesses).

type RebookConfig = {
  minDays: number
  maxDays: number
  seasonal?: { activeMonths: number[] } // 1-12; skip cron outside these months
  message: (name: string, extra?: string) => string
}

const VERTICAL: Record<string, RebookConfig | null> = {
  grooming: {
    minDays: 28,  // 4 weeks
    maxDays: 49,  // 7 weeks
    message: (name, petName) =>
      petName
        ? `Hi ${name}! Time to book ${petName}'s next grooming session. Reply YES and we'll get you scheduled!`
        : `Hi ${name}! It's time for your pet's next grooming visit. Reply YES to book!`,
  },
  spa: {
    minDays: 21,  // 3 weeks
    maxDays: 42,  // 6 weeks
    message: (name) =>
      `Hi ${name}! Time for your next treatment. Your skin will thank you. Reply YES to book your spot!`,
  },
  landscaping: {
    minDays: 7,   // 1 week
    maxDays: 16,  // just over 2 weeks
    seasonal: { activeMonths: [3, 4, 5, 6, 7, 8, 9, 10] }, // March–October only
    message: (name) =>
      `Hi ${name}! Your lawn is due for its next visit. Reply YES and we'll get you on the schedule!`,
  },
  cleaning: {
    minDays: 14,
    maxDays: 28,
    message: (name) =>
      `Hi ${name}! Time for your next cleaning. Reply YES to book — we'll handle the rest!`,
  },
  auto: {
    minDays: 60,  // oil change / service interval
    maxDays: 105,
    message: (name) =>
      `Hi ${name}! Your vehicle may be due for its next service. Reply YES and we'll get you scheduled!`,
  },
  photography: {
    minDays: 90,
    maxDays: 180,
    message: (name) =>
      `Hi ${name}! It's been a while — time to capture some new memories. Reply YES to book a session!`,
  },
  gym: {
    minDays: 7,
    maxDays: 14,
    message: (name) =>
      `Hey ${name}! We miss you at the gym. Come back this week — your progress is waiting. Reply STOP to unsubscribe.`,
  },
  clinic: {
    minDays: 90,
    maxDays: 180,
    message: (name) =>
      `Hi ${name}! It's time to schedule your follow-up visit. Reply YES and we'll get you booked!`,
  },

  // These should never get automated rebook SMS
  contractor: null,   // project-based — unexpected rebook feels like spam
  restaurant: null,   // organic repeat visits, unsolicited SMS is annoying
  foodtruck: null,
  realestate: null,
}

// ── Table definitions per vertical ───────────────────────────────────────────

type TableDef = {
  table: string
  phoneField: string
  nameField: string
  extraField?: string // e.g. pet name for grooming
  rebook_check_table: string
  rebook_check_phone: string
}

const TABLE_MAP: Record<string, TableDef> = {
  grooming: {
    table: "grooming_appointments",
    phoneField: "customer_phone",
    nameField: "customer_name",
    extraField: "dog_name",
    rebook_check_table: "grooming_appointments",
    rebook_check_phone: "customer_phone",
  },
  spa: {
    table: "spa_appointments",
    phoneField: "customer_phone",
    nameField: "customer_name",
    rebook_check_table: "spa_appointments",
    rebook_check_phone: "customer_phone",
  },
  landscaping: {
    table: "landscaping_projects",
    phoneField: "client_phone",
    nameField: "client_name",
    rebook_check_table: "landscaping_projects",
    rebook_check_phone: "client_phone",
  },
  cleaning: {
    table: "cleaning_appointments",
    phoneField: "customer_phone",
    nameField: "customer_name",
    rebook_check_table: "cleaning_appointments",
    rebook_check_phone: "customer_phone",
  },
  auto: {
    table: "auto_appointments",
    phoneField: "customer_phone",
    nameField: "customer_name",
    rebook_check_table: "auto_appointments",
    rebook_check_phone: "customer_phone",
  },
  photography: {
    table: "photography_sessions",
    phoneField: "client_phone",
    nameField: "client_name",
    rebook_check_table: "photography_sessions",
    rebook_check_phone: "client_phone",
  },
  gym: {
    table: "gym_members",
    phoneField: "phone",
    nameField: "name",
    rebook_check_table: "gym_attendance",
    rebook_check_phone: "member_id", // special case handled below
  },
  clinic: {
    table: "clinic_appointments",
    phoneField: "patient_phone",
    nameField: "patient_name",
    rebook_check_table: "clinic_appointments",
    rebook_check_phone: "patient_phone",
  },
}

export async function GET(req: NextRequest) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const now = new Date()
  const currentMonth = now.getMonth() + 1 // 1-12
  let totalSent = 0
  const results: Record<string, number> = {}

  for (const [vertical, config] of Object.entries(VERTICAL)) {
    if (!config) continue // contractor, restaurant, etc.

    // Seasonal gate
    if (config.seasonal && !config.seasonal.activeMonths.includes(currentMonth)) {
      results[vertical] = 0
      continue
    }

    const def = TABLE_MAP[vertical]
    if (!def) continue

    const minAgo = new Date(now.getTime() - config.minDays * 86400000).toISOString()
    const maxAgo = new Date(now.getTime() - config.maxDays * 86400000).toISOString()

    // Gym is special — check attendance, not appointments
    if (vertical === "gym") {
      const sent = await rebookGym(config, minAgo, now)
      results[vertical] = sent
      totalSent += sent
      continue
    }

    // All other verticals: find completed jobs in the window
    const { data: jobs } = await supabase
      .from(def.table)
      .select(`id, ${def.phoneField}, ${def.nameField}${def.extraField ? `, ${def.extraField}` : ""}, updated_at`)
      .eq("status", "completed")
      .gte("updated_at", maxAgo)
      .lte("updated_at", minAgo)
      .limit(200)

    let sent = 0
    for (const job of jobs ?? []) {
      const row = job as Record<string, any>
      const phone = row[def.phoneField]
      const name = row[def.nameField] ?? "there"
      const extra = def.extraField ? row[def.extraField] : undefined
      if (!phone) continue

      // Already rebooked?
      const { data: rebooked } = await supabase
        .from(def.rebook_check_table)
        .select("id").eq(def.rebook_check_phone, phone)
        .gte("created_at", minAgo).limit(1)
      if (rebooked?.length) continue

      // Rebook SMS already sent in this window?
      const { data: alreadySent } = await supabase
        .from("rebook_requests")
        .select("id").eq("customer_phone", phone).eq("business_type", vertical)
        .gte("sent_at", maxAgo).limit(1)
      if (alreadySent?.length) continue

      const guard = await canSend(phone)
      if (!guard.ok) continue

      try {
        await tw.messages.create({
          body: appendStop(config.message(name, extra)),
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: phone,
        })
        await supabase.from("rebook_requests").insert({
          customer_phone: phone,
          customer_name: name,
          business_type: vertical,
          sent_at: now.toISOString(),
        })
        sent++
      } catch (err) {
        console.error(`Rebook SMS failed (${vertical}):`, err)
      }
    }

    results[vertical] = sent
    totalSent += sent
  }

  return NextResponse.json({ ok: true, total_sent: totalSent, by_vertical: results, ran: now.toISOString() })
}

async function rebookGym(config: RebookConfig, minAgo: string, now: Date): Promise<number> {
  const { data: members } = await supabase
    .from("gym_members")
    .select("id, name, phone, tenant_id")
    .eq("status", "active")
    .not("phone", "is", null)
    .limit(500)

  let sent = 0
  for (const member of members ?? []) {
    const { data: lastVisit } = await supabase
      .from("gym_attendance")
      .select("check_in_at")
      .eq("member_id", member.id)
      .order("check_in_at", { ascending: false })
      .limit(1)
      .single()

    const isInactive = !lastVisit?.check_in_at || lastVisit.check_in_at < minAgo
    if (!isInactive) continue

    const { data: alreadySent } = await supabase
      .from("rebook_requests")
      .select("id").eq("customer_phone", member.phone).eq("business_type", "gym")
      .gte("sent_at", minAgo).limit(1)
    if (alreadySent?.length) continue

    const guard = await canSend(member.phone)
    if (!guard.ok) continue

    try {
      await tw.messages.create({
        body: appendStop(config.message(member.name)),
        from: process.env.TWILIO_PHONE_NUMBER!,
        to: member.phone,
      })
      await supabase.from("rebook_requests").insert({
        customer_phone: member.phone,
        customer_name: member.name,
        business_type: "gym",
        sent_at: now.toISOString(),
      })
      sent++
    } catch {}
  }
  return sent
}
