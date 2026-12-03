import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// Runs every 2 hours.
// Finds appointments/jobs past their scheduled time still in "scheduled" status,
// marks them "completed" so the downstream chain (review SMS, rebook) fires automatically.
// This makes the entire loop work even when the owner never opens the dashboard.

type JobRow = {
  id: string
  table: string
  phone_field: string
  name_field: string
}

const TABLES: { table: string; phone: string; name: string; time_field: string; duration_field: string | null }[] = [
  { table: "grooming_appointments",   phone: "customer_phone", name: "customer_name", time_field: "scheduled_date", duration_field: "duration_mins" },
  { table: "landscaping_projects",    phone: "client_phone",   name: "client_name",   time_field: "scheduled_date", duration_field: "duration_minutes" },
  { table: "contractor_jobs",         phone: "client_phone",   name: "client_name",   time_field: "scheduled_date", duration_field: null },
  { table: "spa_appointments",        phone: "customer_phone", name: "customer_name", time_field: "scheduled_date", duration_field: "duration_mins" },
  { table: "clinic_appointments",     phone: "patient_phone",  name: "patient_name",  time_field: "scheduled_date", duration_field: "duration_mins" },
  { table: "auto_appointments",       phone: "customer_phone", name: "customer_name", time_field: "scheduled_date", duration_field: "duration_mins" },
  { table: "photography_sessions",    phone: "client_phone",   name: "client_name",   time_field: "session_date",   duration_field: "duration_mins" },
]

export async function GET(req: NextRequest) {
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const now = new Date()
  const completed: Record<string, number> = {}

  for (const def of TABLES) {
    try {
      // Default buffer: mark complete 30 min after the scheduled date passes
      const cutoff = new Date(now.getTime() - 30 * 60 * 1000).toISOString().split("T")[0]

      const { data: jobs, error } = await supabase
        .from(def.table)
        .select("id")
        .eq("status", "scheduled")
        .lt(def.time_field, cutoff)
        .limit(100)

      if (error || !jobs?.length) continue

      const ids = jobs.map(j => j.id)
      const { error: updateErr } = await supabase
        .from(def.table)
        .update({ status: "completed", updated_at: now.toISOString() })
        .in("id", ids)

      if (!updateErr) {
        completed[def.table] = ids.length
        console.log(`Auto-completed ${ids.length} jobs in ${def.table}`)
      }
    } catch (err) {
      console.error(`auto-complete error for ${def.table}:`, err)
    }
  }

  // Gym classes: mark past scheduled classes as completed
  try {
    const gymCutoff = new Date(now.getTime() - 30 * 60 * 1000).toISOString()
    const { data: classes } = await supabase
      .from("gym_classes")
      .select("id")
      .eq("status", "scheduled")
      .lt("class_date", gymCutoff)
      .limit(100)

    if (classes?.length) {
      await supabase.from("gym_classes").update({ status: "completed" }).in("id", classes.map(c => c.id))
      completed["gym_classes"] = classes.length
    }
  } catch {}

  const total = Object.values(completed).reduce((a, b) => a + b, 0)
  return NextResponse.json({ ok: true, total_completed: total, by_table: completed, ran: now.toISOString() })
}
