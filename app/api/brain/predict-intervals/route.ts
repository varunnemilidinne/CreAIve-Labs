import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// Median of a sorted array
function median(sorted: number[]) {
  if (sorted.length === 0) return null
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

// Build breed-level average intervals from all appointment history across all tenants
async function buildBreedIntervals(businessType: string) {
  const yearAgo = new Date(); yearAgo.setFullYear(yearAgo.getFullYear() - 1)

  const { data: appts } = await supabase
    .from("grooming_appointments")
    .select("customer_name, from_number, dog_name, breed, requested_date, tenant_id")
    .gte("requested_date", yearAgo.toISOString().split("T")[0])
    .eq("status", "completed")
    .order("from_number").order("requested_date")

  if (!appts || appts.length === 0) return {}

  // Group by (from_number OR customer_name) to get sequences per customer
  const byCustomer: Record<string, string[]> = {}
  for (const a of appts) {
    const key = a.from_number || a.customer_name
    if (!key) continue
    if (!byCustomer[key]) byCustomer[key] = []
    byCustomer[key].push(a.requested_date)
  }

  // Compute intervals per customer, then group by breed
  const breedIntervals: Record<string, number[]> = {}
  for (const appt of appts) {
    const key = appt.from_number || appt.customer_name
    if (!key || !appt.breed) continue
    const dates = byCustomer[key]
    if (!dates || dates.length < 2) continue
    const sorted = [...new Set(dates)].sort()
    for (let i = 1; i < sorted.length; i++) {
      const days = Math.round((new Date(sorted[i]).getTime() - new Date(sorted[i - 1]).getTime()) / 86400000)
      if (days < 7 || days > 180) continue  // ignore outliers
      const breed = appt.breed.toLowerCase().trim()
      if (!breedIntervals[breed]) breedIntervals[breed] = []
      breedIntervals[breed].push(days)
    }
  }

  // Compute median per breed
  const result: Record<string, number> = {}
  for (const [breed, intervals] of Object.entries(breedIntervals)) {
    const sorted = [...intervals].sort((a, b) => a - b)
    const m = median(sorted)
    if (m) result[breed] = Math.round(m)
  }

  return result
}

export async function POST(req: NextRequest) {
  try {
    const { tenantId, businessType = "grooming", secretKey } = await req.json()

    // Allow either cron (all tenants) or authenticated tenant user
    if (secretKey !== process.env.CRON_SECRET && !tenantId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (tenantId && secretKey !== process.env.CRON_SECRET) {
      const auth = await requireAuth(req)
      if (!auth?.tenantId || auth.tenantId !== tenantId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
    }

    // Build aggregate breed intervals from all data
    const breedIntervals = await buildBreedIntervals(businessType)

    // Fetch all customer profiles for this tenant (or all tenants for cron)
    let query = supabase.from("customer_profiles")
      .select("id, name, phone, pets, last_call_date, visit_count, business_type, tenant_id, notes")
      .eq("business_type", businessType)
      .not("last_call_date", "is", null)

    if (tenantId) query = query.eq("tenant_id", tenantId)

    const { data: profiles } = await query.limit(2000)
    if (!profiles || profiles.length === 0) {
      return NextResponse.json({ updated: 0, breedIntervals })
    }

    // For each customer, get their personal appointment history
    const now = new Date()
    let updated = 0
    const updates: { id: string; predicted_next_visit: string; avg_interval_days: number }[] = []

    for (const profile of profiles) {
      const phone = profile.phone
      if (!phone) continue

      // Get their personal appointment history
      const { data: personalAppts } = await supabase
        .from("grooming_appointments")
        .select("requested_date")
        .or(`from_number.eq.${phone},customer_name.ilike.%${profile.name ?? ""}%`)
        .eq("tenant_id", profile.tenant_id)
        .eq("status", "completed")
        .order("requested_date")

      let personalInterval: number | null = null
      if (personalAppts && personalAppts.length >= 2) {
        const dates = personalAppts.map(a => a.requested_date).sort()
        const intervals: number[] = []
        for (let i = 1; i < dates.length; i++) {
          const days = Math.round((new Date(dates[i]).getTime() - new Date(dates[i - 1]).getTime()) / 86400000)
          if (days >= 7 && days <= 180) intervals.push(days)
        }
        if (intervals.length > 0) {
          personalInterval = Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length)
        }
      }

      // Get breed for this customer's primary pet
      const primaryPet = profile.pets?.[0]
      const breed = primaryPet?.breed?.toLowerCase().trim() ?? ""
      const breedInterval = breed ? breedIntervals[breed] : null

      // Blend: personal history = 70%, breed average = 30%
      // If no personal history, use breed; if no breed, use business default
      let blendedInterval: number
      if (personalInterval && breedInterval) {
        blendedInterval = Math.round(personalInterval * 0.7 + breedInterval * 0.3)
      } else if (personalInterval) {
        blendedInterval = personalInterval
      } else if (breedInterval) {
        blendedInterval = breedInterval
      } else {
        blendedInterval = businessType === "grooming" ? 42 : 30  // sensible defaults
      }

      const lastVisit = new Date(profile.last_call_date)
      const predictedNext = new Date(lastVisit.getTime() + blendedInterval * 86400000)

      updates.push({
        id: profile.id,
        predicted_next_visit: predictedNext.toISOString().split("T")[0],
        avg_interval_days: blendedInterval,
      })
    }

    // Batch upsert in chunks of 50
    for (let i = 0; i < updates.length; i += 50) {
      const chunk = updates.slice(i, i + 50)
      for (const u of chunk) {
        await supabase.from("customer_profiles").update({
          predicted_next_visit: u.predicted_next_visit,
          avg_interval_days: u.avg_interval_days,
        }).eq("id", u.id)
      }
      updated += chunk.length
    }

    return NextResponse.json({
      updated,
      breedIntervals,
      message: `Predicted next visits calculated for ${updated} customers`,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
