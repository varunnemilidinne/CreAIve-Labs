import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("google-business.weekly-post")

async function refreshGBPToken(tenantId: string, refreshToken: string): Promise<string | null> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_ADS_CLIENT_ID!,
      client_secret: process.env.GOOGLE_ADS_CLIENT_SECRET!,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  })
  const data = await res.json()
  if (!data.access_token) return null
  await supabase.from("tenants").update({ gbp_access_token: data.access_token }).eq("id", tenantId)
  return data.access_token
}

export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization")
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const { data: tenants } = await supabase
    .from("tenants")
    .select("id, name, business_type, gbp_access_token, gbp_refresh_token, gbp_location_id")
    .not("gbp_access_token", "is", null)
    .not("gbp_location_id", "is", null)

  if (!tenants?.length) {
    return NextResponse.json({ posted: 0, message: "No GBP-connected tenants" })
  }

  let posted = 0
  let failed = 0

  for (const tenant of tenants) {
    try {
      const aiRes = await anthropic.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 200,
        messages: [{
          role: "user",
          content: `Write a short, friendly Google Business weekly update post for a ${tenant.business_type || "local"} business called "${tenant.name}". Keep it 1-2 sentences. Professional tone. No hashtags. No emojis. Just plain text.`,
        }],
      })
      const summary = (aiRes.content[0] as { type: string; text: string }).text?.trim()
      if (!summary) { failed++; continue }

      let token = tenant.gbp_access_token

      const post = (t: string) => fetch(
        `https://mybusiness.googleapis.com/v4/${tenant.gbp_location_id}/localPosts`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${t}`, "Content-Type": "application/json" },
          body: JSON.stringify({ languageCode: "en-US", summary, topicType: "STANDARD" }),
        }
      )

      let res = await post(token)
      if (res.status === 401 && tenant.gbp_refresh_token) {
        const newToken = await refreshGBPToken(tenant.id, tenant.gbp_refresh_token)
        if (newToken) { token = newToken; res = await post(token) }
      }

      if (res.ok) posted++
      else { console.warn(`GBP post failed for ${tenant.name}:`, await res.text()); failed++ }
    } catch (err) {
      console.error(`Error posting for tenant ${tenant.id}:`, err)
      failed++
    }
  }

  return NextResponse.json({ posted, failed, total: tenants.length })
}
