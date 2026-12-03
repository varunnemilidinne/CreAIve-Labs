import { NextRequest, NextResponse } from "next/server"
import { readState } from "@/lib/oauth-state"
import { createClient } from "@supabase/supabase-js"

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
const REDIRECT_URI = `${APP_URL}/api/google-ads/callback`

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const MARKETING_PATH: Record<string, string> = {
  restaurant:  "/dashboard/restaurant/marketing",
  grooming:    "/dashboard/grooming/marketing",
  spa:         "/dashboard/spa/marketing",
  clinic:      "/dashboard/clinic/marketing",
  landscaping: "/dashboard/landscaping/marketing",
  contractor:  "/dashboard/contractor/marketing",
}

async function marketingPath(tenantId: string): Promise<string> {
  const { data } = await supabase.from("tenants").select("business_type").eq("id", tenantId).single()
  return MARKETING_PATH[data?.business_type ?? ""] ?? "/dashboard/restaurant/marketing"
}

function redir(path: string, qs: string) {
  return NextResponse.redirect(`${APP_URL}${path}?${qs}`)
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const code = searchParams.get("code")
  const state = searchParams.get("state")
  const error = searchParams.get("error")

  // Try early extraction so error redirects land on the right dashboard
  let earlyTenantId: string | null = null
  if (state) {
    try { earlyTenantId = readState(state).tenantId } catch { /* ignore */ }
  }
  const fallbackPath = earlyTenantId ? await marketingPath(earlyTenantId) : "/dashboard/restaurant/marketing"

  if (error) {
    return redir(fallbackPath, "error=google_ads_denied")
  }

  if (!code || !state) {
    return redir(fallbackPath, "error=invalid_state")
  }

  let tenantId: string
  try {
    const decoded = readState(state)
    tenantId = decoded.tenantId
  } catch {
    return redir(fallbackPath, "error=invalid_state")
  }

  // Exchange code for tokens
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_ADS_CLIENT_ID!,
      client_secret: process.env.GOOGLE_ADS_CLIENT_SECRET!,
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code",
    }),
  })
  const tokenData = await tokenRes.json()

  if (!tokenData.access_token) {
    return redir(await marketingPath(tenantId), "error=token_failed")
  }

  const accessToken: string = tokenData.access_token
  const newRefreshToken: string | null = tokenData.refresh_token ?? null

  // If Google didn't return a new refresh token (already authorized before),
  // keep the existing one from the database
  let refreshToken = newRefreshToken
  if (!refreshToken) {
    const { data: existing } = await supabase
      .from("tenants")
      .select("google_ads_refresh_token")
      .eq("id", tenantId)
      .single()
    refreshToken = existing?.google_ads_refresh_token ?? null
  }

  if (!refreshToken) {
    return redir(await marketingPath(tenantId), "error=no_refresh_token")
  }

  // Fetch accessible customer accounts
  let customerId: string | null = null
  try {
    const customersRes = await fetch(
      "https://googleads.googleapis.com/v18/customers:listAccessibleCustomers",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "developer-token": process.env.GOOGLE_ADS_DEVELOPER_TOKEN!,
        },
      }
    )
    const customersData = await customersRes.json()
    const names: string[] = customersData.resourceNames ?? []
    customerId = names[0]?.replace("customers/", "") ?? null
  } catch {
    // Non-fatal — user can set customer ID manually
  }

  const updatePayload: Record<string, string> = {
    google_ads_refresh_token: refreshToken,
  }
  if (customerId) updatePayload.google_ads_customer_id = customerId

  await supabase.from("tenants").update(updatePayload).eq("id", tenantId)

  return redir(await marketingPath(tenantId), "gads=1")
}
