import { NextRequest, NextResponse } from "next/server"
import { readState } from "@/lib/oauth-state"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const TIKTOK_CLIENT_KEY = process.env.TIKTOK_CLIENT_KEY!
const TIKTOK_CLIENT_SECRET = process.env.TIKTOK_CLIENT_SECRET!
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
const REDIRECT_URI = `${APP_URL}/api/tiktok/callback`

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const code = searchParams.get("code")
  const state = searchParams.get("state")
  const error = searchParams.get("error")

  if (error) {
    return NextResponse.redirect(`${APP_URL}/dashboard/restaurant/marketing?error=tiktok_denied`)
  }

  if (!code || !state) {
    return NextResponse.redirect(`${APP_URL}/dashboard/restaurant/marketing?error=tiktok_failed`)
  }

  let tenantId: string
  try {
    const decoded = readState(state)
    tenantId = decoded.tenantId
  } catch {
    return NextResponse.redirect(`${APP_URL}/dashboard/restaurant/marketing?error=tiktok_failed`)
  }

  try {
    const tokenRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_key: TIKTOK_CLIENT_KEY,
        client_secret: TIKTOK_CLIENT_SECRET,
        code,
        grant_type: "authorization_code",
        redirect_uri: REDIRECT_URI,
      }),
    })

    const data = await tokenRes.json()
    if (!data.access_token) {
      return NextResponse.redirect(`${APP_URL}/dashboard/restaurant/marketing?error=tiktok_failed`)
    }

    await supabase.from("tenants").update({
      tiktok_access_token: data.access_token,
    }).eq("id", tenantId)

    return NextResponse.redirect(`${APP_URL}/dashboard/restaurant/marketing?tiktok_connected=1`)
  } catch {
    return NextResponse.redirect(`${APP_URL}/dashboard/restaurant/marketing?error=tiktok_failed`)
  }
}
