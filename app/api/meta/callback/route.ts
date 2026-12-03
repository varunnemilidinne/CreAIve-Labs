import { NextRequest, NextResponse } from "next/server"
import { readState } from "@/lib/oauth-state"
import { createClient } from "@supabase/supabase-js"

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

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"

async function marketingPath(tenantId: string): Promise<string> {
  const { data } = await supabase.from("tenants").select("business_type").eq("id", tenantId).single()
  return MARKETING_PATH[data?.business_type ?? ""] ?? "/dashboard/restaurant/marketing"
}

function redir(path: string, qs: string) {
  return NextResponse.redirect(`${APP_URL}${path}?${qs}`)
}

const FB_APP_ID = process.env.FACEBOOK_APP_ID!
const FB_APP_SECRET = process.env.FACEBOOK_APP_SECRET!
const REDIRECT_URI = `${APP_URL}/api/meta/callback`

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
    return redir(fallbackPath, "error=meta_denied")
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

  // Exchange code for short-lived token
  const tokenRes = await fetch(
    `https://graph.facebook.com/v19.0/oauth/access_token?client_id=${FB_APP_ID}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}&client_secret=${FB_APP_SECRET}&code=${code}`
  )
  const tokenData = await tokenRes.json()
  if (!tokenData.access_token) {
    return redir(await marketingPath(tenantId), "error=token_failed")
  }

  // Exchange for long-lived user token (~60 days)
  const longRes = await fetch(
    `https://graph.facebook.com/v19.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${FB_APP_ID}&client_secret=${FB_APP_SECRET}&fb_exchange_token=${tokenData.access_token}`
  )
  const longData = await longRes.json()
  const accessToken = longData.access_token ?? tokenData.access_token
  // Save expiry so we can auto-refresh before it lapses (default 60 days)
  const expiresInSec = longData.expires_in ?? 60 * 24 * 3600
  const metaTokenExpiresAt = new Date(Date.now() + expiresInSec * 1000).toISOString()

  // Get user's ad accounts
  const acctRes = await fetch(`https://graph.facebook.com/v19.0/me/adaccounts?fields=id,name,account_status&access_token=${accessToken}`)
  const acctData = await acctRes.json()
  const adAccount = acctData.data?.[0]

  // Get Facebook pages
  const pagesRes = await fetch(`https://graph.facebook.com/v19.0/me/accounts?fields=id,name,access_token&access_token=${accessToken}`)
  const pagesData = await pagesRes.json()
  const firstPage = pagesData.data?.[0]
  const fbPageId: string | null = firstPage?.id ?? null
  const fbPageToken: string | null = firstPage?.access_token ?? null

  // Get linked Instagram business account
  let igUserId: string | null = null
  if (fbPageId && fbPageToken) {
    const igRes = await fetch(`https://graph.facebook.com/v19.0/${fbPageId}?fields=instagram_business_account&access_token=${fbPageToken}`)
    const igData = await igRes.json()
    igUserId = igData.instagram_business_account?.id ?? null
  }

  await supabase.from("tenants").update({
    meta_access_token: accessToken,
    meta_token_expires_at: metaTokenExpiresAt,
    meta_ad_account_id: adAccount?.id ?? null,
    meta_ad_account_name: adAccount?.name ?? null,
    facebook_page_id: fbPageId,
    facebook_access_token: fbPageToken,  // page token — permanent, never expires
    instagram_user_id: igUserId,
    instagram_access_token: fbPageToken, // page token — permanent, never expires
  }).eq("id", tenantId)

  return redir(await marketingPath(tenantId), "connected=1")
}
