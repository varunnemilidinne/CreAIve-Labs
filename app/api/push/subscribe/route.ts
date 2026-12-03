import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

export const dynamic = "force-dynamic"

function getAdmin() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const supabaseAdmin = getAdmin()
    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { subscription, apnsToken, tz } = await req.json()
    const ua = (req.headers.get("user-agent") || "").slice(0, 300)
    const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser"
    const os = /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : ""
    const webLabel = os ? `${browser} on ${os}` : browser

    // Device time zone, used to hold admin notifications during quiet hours.
    if (typeof tz === "string" && tz.length < 64) {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: tz })
        await supabaseAdmin.from("notification_prefs").upsert({ user_id: user.id, tz, updated_at: new Date().toISOString() }, { onConflict: "user_id" })
      } catch {}
    }

    // iOS app: Apple device token (hex), stored as endpoint "apns:<token>".
    if (typeof apnsToken === "string") {
      if (!/^[0-9a-fA-F]{32,200}$/.test(apnsToken)) return NextResponse.json({ error: "Invalid token" }, { status: 400 })
      await supabaseAdmin.from("push_subscriptions").upsert({
        user_id: user.id,
        endpoint: `apns:${apnsToken.toLowerCase()}`,
        keys: { platform: "ios" },
        platform: "ios", device_label: "iPhone (CreAIve app)", user_agent: ua,
        updated_at: new Date().toISOString(),
      }, { onConflict: "endpoint" })
      return NextResponse.json({ ok: true })
    }

    if (!subscription?.endpoint) return NextResponse.json({ error: "Invalid subscription" }, { status: 400 })

    await supabaseAdmin.from("push_subscriptions").upsert({
      user_id: user.id,
      endpoint: subscription.endpoint,
      keys: subscription.keys,
      platform: "web", device_label: webLabel, user_agent: ua,
      updated_at: new Date().toISOString(),
    }, { onConflict: "endpoint" })

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
