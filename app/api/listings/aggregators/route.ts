import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const BL_KEY = process.env.BRIGHTLOCAL_API_KEY
const BL_BASE = "https://tools.brightlocal.com/seo-tools/api"

export const AGGREGATORS = [
  { name: "Neustar / Localeze", id: "neustar", description: "Feeds 300+ directories including Bing, Yelp, and local sites" },
  { name: "Foursquare / Factual", id: "foursquare", description: "Powers Apple Maps, Snapchat, Uber and navigation apps" },
  { name: "Data Axle", id: "data_axle", description: "Source for AT&T, InfoUSA, WhitePages and thousands of niche sites" },
  { name: "Acxiom", id: "acxiom", description: "Powers major publisher networks and voice search (Alexa, Siri)" },
]

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { data: settings } = await supabase
    .from("tenant_settings")
    .select("brightlocal_campaign_id, brightlocal_submitted_at, brightlocal_status")
    .eq("tenant_id", auth.tenantId)
    .maybeSingle()

  if (!BL_KEY) {
    return NextResponse.json({
      available: false,
      reason: "BRIGHTLOCAL_API_KEY not configured",
      aggregators: AGGREGATORS.map(a => ({ ...a, status: "not_configured" })),
    })
  }

  if (!settings?.brightlocal_campaign_id) {
    return NextResponse.json({
      available: true,
      submitted: false,
      aggregators: AGGREGATORS.map(a => ({ ...a, status: "pending" })),
    })
  }

  // Check campaign status from BrightLocal
  let campaignStatus = settings.brightlocal_status ?? "submitted"
  try {
    const statusRes = await fetch(
      `${BL_BASE}/v4/lsw/location/citation-burst-status?api-key=${BL_KEY}&campaign-id=${settings.brightlocal_campaign_id}`
    )
    const statusData = await statusRes.json()
    if (statusData.status) campaignStatus = statusData.status
  } catch { /* non-fatal */ }

  return NextResponse.json({
    available: true,
    submitted: true,
    campaignId: settings.brightlocal_campaign_id,
    submittedAt: settings.brightlocal_submitted_at,
    status: campaignStatus,
    aggregators: AGGREGATORS.map(a => ({ ...a, status: campaignStatus === "complete" ? "live" : "submitted" })),
    note: "Aggregators propagate to 300+ directories over 3–6 months automatically.",
  })
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  if (!BL_KEY) {
    return NextResponse.json({ error: "BrightLocal not configured. Add BRIGHTLOCAL_API_KEY to environment variables." }, { status: 503 })
  }

  const { data: tenant } = await supabase
    .from("tenants")
    .select("name, phone, store_address, website, business_type")
    .eq("id", auth.tenantId)
    .single()

  if (!tenant) return NextResponse.json({ error: "Tenant not found" }, { status: 404 })

  const addressParts = (tenant.store_address ?? "").split(",").map((s: string) => s.trim())

  // Create BrightLocal citation burst campaign
  const formData = new URLSearchParams({
    "api-key": BL_KEY,
    "business-name": tenant.name ?? "",
    "business-phone": tenant.phone ?? "",
    "address1": addressParts[0] ?? "",
    "city": addressParts[1] ?? "",
    "state-code": addressParts[2] ?? "",
    "postcode": addressParts[3] ?? "",
    "website": tenant.website ?? "",
    "country-code": "USA",
    "business-category-id": categoryId(tenant.business_type),
    "white-label-profile-id": "1",
  })

  const res = await fetch(`${BL_BASE}/v4/lsw/location/citation-burst`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formData,
  })
  const data = await res.json()

  if (!res.ok || data.error) {
    return NextResponse.json({ error: data.error ?? "BrightLocal submission failed" }, { status: 500 })
  }

  const campaignId = data["campaign-id"] ?? data.campaignId

  await supabase.from("tenant_settings").upsert({
    tenant_id: auth.tenantId,
    brightlocal_campaign_id: String(campaignId),
    brightlocal_submitted_at: new Date().toISOString(),
    brightlocal_status: "submitted",
    updated_at: new Date().toISOString(),
  }, { onConflict: "tenant_id" })

  return NextResponse.json({
    submitted: true,
    campaignId,
    aggregators: AGGREGATORS.length,
    note: "Your business will appear across 300+ directories over the next 3–6 months.",
  })
}

function categoryId(businessType: string): string {
  const map: Record<string, string> = {
    restaurant: "769",
    grooming: "722",
    spa: "722",
    clinic: "638",
    landscaping: "694",
    contractor: "681",
  }
  return map[businessType] ?? "769"
}
