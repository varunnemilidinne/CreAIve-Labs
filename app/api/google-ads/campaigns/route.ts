import { NextRequest, NextResponse } from "next/server"
import { requireAuth } from "@/lib/api-auth"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const DEVELOPER_TOKEN = process.env.GOOGLE_ADS_DEVELOPER_TOKEN!
const CLIENT_ID = process.env.GOOGLE_ADS_CLIENT_ID!
const CLIENT_SECRET = process.env.GOOGLE_ADS_CLIENT_SECRET!

async function getAccessToken(refreshToken: string): Promise<{ token: string | null; revoked: boolean; errorMsg?: string }> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  })
  const text = await res.text()
  try {
    const data = JSON.parse(text)
    const revoked = data.error === "invalid_grant" || data.error === "invalid_client"
    return { token: data.access_token ?? null, revoked, errorMsg: data.error_description ?? data.error }
  } catch {
    console.error("Token endpoint non-JSON:", text.slice(0, 300))
    return { token: null, revoked: false, errorMsg: "Token endpoint returned invalid response" }
  }
}

async function searchGoogleAds(customerId: string, accessToken: string, query: string) {
  const managerCustomerId = process.env.GOOGLE_ADS_MANAGER_CUSTOMER_ID
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "developer-token": DEVELOPER_TOKEN,
    "Content-Type": "application/json",
  }
  if (managerCustomerId) headers["login-customer-id"] = managerCustomerId

  const res = await fetch(
    `https://googleads.googleapis.com/v18/customers/${customerId}/googleAds:search`,
    { method: "POST", headers, body: JSON.stringify({ query }) }
  )
  const text = await res.text()
  try {
    return JSON.parse(text)
  } catch {
    console.error("Google Ads API non-JSON:", text.slice(0, 300))
    return { error: { message: "Google Ads API returned invalid response" } }
  }
}

// GET — list campaigns with 30-day metrics
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!auth?.tenantId) return NextResponse.json({ connected: false, campaigns: [] })

    const { data: tenant, error: dbError } = await supabase
      .from("tenants")
      .select("google_ads_refresh_token, google_ads_customer_id")
      .eq("id", auth.tenantId)
      .maybeSingle()

    if (dbError) {
      console.error("DB error fetching tenant:", dbError.message)
      return NextResponse.json({ connected: false, campaigns: [], error: dbError.message })
    }

    if (!tenant?.google_ads_refresh_token) {
      return NextResponse.json({ connected: false, campaigns: [] })
    }

    const { token: accessToken, revoked, errorMsg } = await getAccessToken(tenant.google_ads_refresh_token)
    if (!accessToken) {
      if (revoked) {
        await supabase.from("tenants").update({ google_ads_refresh_token: null, google_ads_customer_id: null }).eq("id", auth.tenantId)
        return NextResponse.json({ connected: false, campaigns: [] })
      }
      return NextResponse.json({ connected: true, error: errorMsg ?? "Token refresh failed — please try again", campaigns: [] })
    }

    const customerId = tenant.google_ads_customer_id
    if (!customerId) {
      return NextResponse.json({ connected: true, needsCustomerId: true, campaigns: [] })
    }

    const query = `
      SELECT
        campaign.id,
        campaign.name,
        campaign.status,
        campaign.advertising_channel_type,
        campaign_budget.amount_micros,
        metrics.impressions,
        metrics.clicks,
        metrics.cost_micros,
        metrics.conversions,
        metrics.ctr
      FROM campaign
      WHERE segments.date DURING LAST_30_DAYS
      ORDER BY metrics.cost_micros DESC
      LIMIT 50
    `

    const data = await searchGoogleAds(customerId, accessToken, query)

    if (data.error) {
      return NextResponse.json({ connected: true, error: data.error.message ?? JSON.stringify(data.error), campaigns: [] })
    }

    const campaigns = (data.results ?? []).map((r: any) => ({
      id: r.campaign?.id,
      name: r.campaign?.name,
      status: r.campaign?.status,
      type: r.campaign?.advertisingChannelType,
      budgetMicros: r.campaignBudget?.amountMicros ?? 0,
      impressions: r.metrics?.impressions ?? 0,
      clicks: r.metrics?.clicks ?? 0,
      costMicros: r.metrics?.costMicros ?? 0,
      conversions: r.metrics?.conversions ?? 0,
      ctr: r.metrics?.ctr ?? 0,
    }))

    return NextResponse.json({ connected: true, campaigns })
  } catch (e: any) {
    console.error("Google Ads campaigns GET error:", e?.message ?? e)
    return NextResponse.json({ connected: false, campaigns: [], error: e?.message ?? "Internal error" })
  }
}

// POST — set customer ID for this tenant
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await req.json()
  const customerId = body.customerId?.replace(/-/g, "").trim()

  if (!customerId) return NextResponse.json({ error: "customerId required" }, { status: 400 })

  await supabase
    .from("tenants")
    .update({ google_ads_customer_id: customerId })
    .eq("id", auth.tenantId)

  return NextResponse.json({ ok: true })
}

// DELETE — disconnect Google Ads
export async function DELETE(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  await supabase
    .from("tenants")
    .update({ google_ads_refresh_token: null, google_ads_customer_id: null })
    .eq("id", auth.tenantId)

  return NextResponse.json({ ok: true })
}
