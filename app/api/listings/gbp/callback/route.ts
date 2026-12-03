import { NextRequest, NextResponse } from "next/server"
import { readState } from "@/lib/oauth-state"
import { createClient } from "@supabase/supabase-js"

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
const REDIRECT_URI = `${APP_URL}/api/listings/gbp/callback`

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const code = searchParams.get("code")
  const state = searchParams.get("state")
  const error = searchParams.get("error")

  if (error || !code || !state) {
    return NextResponse.redirect(`${APP_URL}/dashboard/listings?error=gbp_denied`)
  }

  let tenantId: string
  try {
    tenantId = readState(state).tenantId
  } catch {
    return NextResponse.redirect(`${APP_URL}/dashboard/listings?error=invalid_state`)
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
  const tokens = await tokenRes.json()
  if (!tokens.access_token) {
    return NextResponse.redirect(`${APP_URL}/dashboard/listings?error=gbp_token_failed`)
  }

  // Fetch GBP accounts
  let accountId: string | null = null
  let locationId: string | null = null
  try {
    const acctRes = await fetch("https://mybusinessaccountmanagement.googleapis.com/v1/accounts", {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })
    const acctData = await acctRes.json()
    const firstAccount = acctData.accounts?.[0]
    accountId = firstAccount?.name ?? null

    if (accountId) {
      const locRes = await fetch(
        `https://mybusinessbusinessinformation.googleapis.com/v1/${accountId}/locations?readMask=name,title,phoneNumbers,websiteUri,regularHours,storefrontAddress`,
        { headers: { Authorization: `Bearer ${tokens.access_token}` } }
      )
      const locData = await locRes.json()
      const firstLocation = locData.locations?.[0]
      locationId = firstLocation?.name ?? null
    }
  } catch { /* non-fatal */ }

  // Persist to tenants table
  const patch: Record<string, string | null> = {
    gbp_access_token: tokens.access_token,
  }
  if (tokens.refresh_token) patch.gbp_refresh_token = tokens.refresh_token
  if (accountId) patch.gbp_account_id = accountId
  if (locationId) patch.gbp_location_id = locationId

  await supabase.from("tenants").update(patch).eq("id", tenantId)

  return NextResponse.redirect(`${APP_URL}/dashboard/listings?gbp=1`)
}
