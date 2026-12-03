import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const SYNUP_BASE = "https://api.synup.com/v1"
const SYNUP_KEY = process.env.SYNUP_API_KEY

const TRACKED_DIRECTORIES = [
  "Google", "Apple Maps", "Bing", "Yelp", "Facebook",
  "TripAdvisor", "Foursquare", "Yellow Pages", "Nextdoor",
  "MapQuest", "Here Maps", "CitySearch", "Superpages", "MerchantCircle",
]

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  if (!SYNUP_KEY) {
    return NextResponse.json({ available: false, reason: "SYNUP_API_KEY not configured" })
  }

  const { data: settings } = await supabase
    .from("tenant_settings")
    .select("synup_location_id, synup_synced_at")
    .eq("tenant_id", auth.tenantId)
    .maybeSingle()

  if (!settings?.synup_location_id) {
    return NextResponse.json({ available: true, synced: false, directories: [] })
  }

  // Fetch listing status from Synup
  const res = await fetch(`${SYNUP_BASE}/businesses/${settings.synup_location_id}/listings`, {
    headers: { Authorization: `Bearer ${SYNUP_KEY}`, "Content-Type": "application/json" },
  })

  if (!res.ok) {
    return NextResponse.json({ available: true, synced: true, directories: [], syncedAt: settings.synup_synced_at, error: "Could not fetch status" })
  }

  const data = await res.json()
  const listings = (data.listings ?? []).map((l: any) => ({
    name: l.publisher ?? l.site,
    status: l.status ?? "pending",
    url: l.listing_url ?? null,
    lastUpdated: l.updated_at ?? null,
  }))

  return NextResponse.json({ available: true, synced: true, directories: listings, syncedAt: settings.synup_synced_at })
}

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  if (!SYNUP_KEY) {
    return NextResponse.json({ error: "Synup not configured. Add SYNUP_API_KEY to environment variables." }, { status: 503 })
  }

  const { data: tenant } = await supabase
    .from("tenants")
    .select("name, phone, store_address, website, business_type")
    .eq("id", auth.tenantId)
    .single()

  if (!tenant) return NextResponse.json({ error: "Tenant not found" }, { status: 404 })

  const { data: settings } = await supabase
    .from("tenant_settings")
    .select("synup_location_id")
    .eq("tenant_id", auth.tenantId)
    .maybeSingle()

  // Parse address
  const addressParts = (tenant.store_address ?? "").split(",").map((s: string) => s.trim())
  const businessPayload = {
    name: tenant.name,
    phone: tenant.phone,
    address: {
      street: addressParts[0] ?? "",
      city: addressParts[1] ?? "",
      state: addressParts[2] ?? "",
      zip: addressParts[3] ?? "",
      country: "US",
    },
    website: tenant.website ?? "",
    categories: [tenant.business_type],
  }

  let locationId = settings?.synup_location_id

  if (locationId) {
    // Update existing
    await fetch(`${SYNUP_BASE}/businesses/${locationId}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${SYNUP_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(businessPayload),
    })
  } else {
    // Create new
    const createRes = await fetch(`${SYNUP_BASE}/businesses`, {
      method: "POST",
      headers: { Authorization: `Bearer ${SYNUP_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(businessPayload),
    })
    const createData = await createRes.json()
    locationId = createData.id ?? createData.business?.id

    if (!locationId) {
      return NextResponse.json({ error: "Failed to create Synup listing" }, { status: 500 })
    }
  }

  await supabase.from("tenant_settings").upsert({
    tenant_id: auth.tenantId,
    synup_location_id: locationId,
    synup_synced_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: "tenant_id" })

  return NextResponse.json({ synced: true, locationId, directoriesTargeted: TRACKED_DIRECTORIES.length })
}
