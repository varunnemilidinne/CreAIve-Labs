import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const [tenantRes, settingsRes] = await Promise.all([
    supabase.from("tenants").select("name, phone, store_address, website, gbp_access_token, gbp_location_id").eq("id", auth.tenantId).single(),
    supabase.from("tenant_settings").select("synup_location_id, synup_synced_at, brightlocal_campaign_id, brightlocal_submitted_at, brightlocal_status").eq("tenant_id", auth.tenantId).maybeSingle(),
  ])

  const tenant = tenantRes.data
  const settings = settingsRes.data

  return NextResponse.json({
    business: {
      name: tenant?.name,
      phone: tenant?.phone,
      address: tenant?.store_address,
      website: tenant?.website,
    },
    layers: {
      gbp: {
        connected: !!tenant?.gbp_access_token,
        hasLocation: !!tenant?.gbp_location_id,
      },
      synup: {
        configured: !!process.env.SYNUP_API_KEY,
        synced: !!settings?.synup_location_id,
        syncedAt: settings?.synup_synced_at ?? null,
      },
      aggregators: {
        configured: !!process.env.BRIGHTLOCAL_API_KEY,
        submitted: !!settings?.brightlocal_campaign_id,
        submittedAt: settings?.brightlocal_submitted_at ?? null,
        status: settings?.brightlocal_status ?? null,
      },
    },
  })
}
