import { NextRequest, NextResponse } from "next/server"
import { signState } from "@/lib/oauth-state"
import { requireAuth } from "@/lib/api-auth"

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
const REDIRECT_URI = `${APP_URL}/api/google-ads/callback`

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const qTenantId = searchParams.get("tenantId")

  let tenantId: string | null = qTenantId
  let userId = "unknown"

  if (!tenantId) {
    const auth = await requireAuth(req)
    if (!auth?.tenantId) {
      return NextResponse.redirect(`${APP_URL}/login`)
    }
    tenantId = auth.tenantId
    userId = auth.userId
  }

  const state = signState({ tenantId, userId })

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth")
  url.searchParams.set("client_id", process.env.GOOGLE_ADS_CLIENT_ID!)
  url.searchParams.set("redirect_uri", REDIRECT_URI)
  url.searchParams.set("scope", "https://www.googleapis.com/auth/adwords")
  url.searchParams.set("state", state)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("access_type", "offline")
  url.searchParams.set("prompt", "consent")

  return NextResponse.redirect(url.toString())
}
