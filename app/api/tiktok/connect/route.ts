import { NextRequest, NextResponse } from "next/server"
import { signState } from "@/lib/oauth-state"
import { requireAuth } from "@/lib/api-auth"

const TIKTOK_CLIENT_KEY = process.env.TIKTOK_CLIENT_KEY
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
const REDIRECT_URI = `${APP_URL}/api/tiktok/callback`

function buildTikTokOAuthUrl(tenantId: string): string {
  const state = signState({ tenantId })
  const url = new URL("https://www.tiktok.com/v2/auth/authorize/")
  url.searchParams.set("client_key", TIKTOK_CLIENT_KEY!)
  url.searchParams.set("scope", "video.upload,video.publish,user.info.basic")
  url.searchParams.set("response_type", "code")
  url.searchParams.set("redirect_uri", REDIRECT_URI)
  url.searchParams.set("state", state)
  return url.toString()
}

// POST — authenticated: returns { url } for the frontend to navigate to
export async function POST(req: NextRequest) {
  if (!TIKTOK_CLIENT_KEY) return NextResponse.json({ error: "TikTok not configured" }, { status: 500 })
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json({ url: buildTikTokOAuthUrl(auth.tenantId) })
}

// GET — kept for backward compat; requires auth via Bearer token
export async function GET(req: NextRequest) {
  if (!TIKTOK_CLIENT_KEY) {
    return NextResponse.redirect(`${APP_URL}/dashboard/restaurant/marketing?error=tiktok_not_configured`)
  }
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.redirect(`${APP_URL}/login`)
  return NextResponse.redirect(buildTikTokOAuthUrl(auth.tenantId))
}
