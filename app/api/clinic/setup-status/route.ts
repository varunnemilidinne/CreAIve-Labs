import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

async function getTenantId(token: string): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
  return profile?.tenant_id ?? null
}

export async function GET(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const tenantId = await getTenantId(token)
  if (!tenantId) return NextResponse.json({ error: "No tenant" }, { status: 401 })

  const [
    tenantRes,
    settingsRes,
    staffRes,
    appointmentsRes,
    inventoryRes,
    medicationsRes,
    vaccinationsRes,
  ] = await Promise.all([
    supabase.from("tenants").select("name, phone, retell_phone_number, store_address, google_review_link").eq("id", tenantId).maybeSingle(),
    supabase.from("tenant_settings").select("twilio_account_sid, feature_reviews, feature_sms, feature_ai_calls, feature_brain").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId).eq("role", "clinic_staff"),
    supabase.from("clinic_appointments").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("inventory").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("prescriptions").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("vaccination_records").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
  ])

  const tenant = tenantRes.data
  const settings = settingsRes.data

  return NextResponse.json({
    hasStoreAddress: !!tenant?.store_address,
    retellPhone: tenant?.retell_phone_number ?? tenant?.phone ?? null,
    hasRetellPhone: !!(tenant?.retell_phone_number ?? tenant?.phone),
    hasGoogleReviewLink: !!tenant?.google_review_link,
    staffCount: staffRes.count ?? 0,
    appointmentCount: appointmentsRes.count ?? 0,
    inventoryCount: inventoryRes.count ?? 0,
    medicationCount: medicationsRes.count ?? 0,
    vaccinationCount: vaccinationsRes.count ?? 0,
    hasTwilio: !!settings?.twilio_account_sid,
    featureReviews: settings?.feature_reviews ?? false,
    featureSms: settings?.feature_sms ?? false,
    featureAiCalls: settings?.feature_ai_calls ?? false,
    featureBrain: settings?.feature_brain ?? false,
  })
}
