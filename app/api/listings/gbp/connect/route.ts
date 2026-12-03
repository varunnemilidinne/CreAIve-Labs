import { NextRequest, NextResponse } from "next/server"
import { signState } from "@/lib/oauth-state"
import { requireAuth } from "@/lib/api-auth"

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"

export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.redirect(`${APP_URL}/login`)

  const state = signState({ tenantId: auth.tenantId })

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth")
  url.searchParams.set("client_id", process.env.GOOGLE_ADS_CLIENT_ID!)
  url.searchParams.set("redirect_uri", `${APP_URL}/api/listings/gbp/callback`)
  url.searchParams.set("scope", [
    "https://www.googleapis.com/auth/business.manage",
    "https://www.googleapis.com/auth/userinfo.email",
  ].join(" "))
  url.searchParams.set("state", state)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("access_type", "offline")
  url.searchParams.set("prompt", "consent")

  return NextResponse.redirect(url.toString())
}
