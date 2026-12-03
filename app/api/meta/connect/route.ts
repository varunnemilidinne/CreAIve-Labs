import { NextRequest, NextResponse } from "next/server"
import { signState } from "@/lib/oauth-state"
import { requireAuth } from "@/lib/api-auth"
import { createClient } from "@supabase/supabase-js"

const FB_APP_ID = process.env.FACEBOOK_APP_ID!
const REDIRECT_URI = `${process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"}/api/meta/callback`

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

function buildMetaOAuthUrl(tenantId: string, userId: string): string {
  const state = signState({ tenantId, userId })
  const url = new URL("https://www.facebook.com/v19.0/dialog/oauth")
  url.searchParams.set("client_id", FB_APP_ID)
  url.searchParams.set("redirect_uri", REDIRECT_URI)
  url.searchParams.set("scope", "ads_management,ads_read,business_management,pages_read_engagement,pages_show_list")
  url.searchParams.set("state", state)
  url.searchParams.set("response_type", "code")
  return url.toString()
}

// POST — authenticated: returns { url } for the frontend to navigate to
export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json({ url: buildMetaOAuthUrl(auth.tenantId, auth.userId) })
}

// GET — kept for backward compat; requires auth via Bearer token
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) {
    return NextResponse.redirect(`${process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"}/login`)
  }
  return NextResponse.redirect(buildMetaOAuthUrl(auth.tenantId, auth.userId))
}
