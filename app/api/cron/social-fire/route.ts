import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization")
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  // Auto-refresh Meta user tokens expiring within 14 days
  await refreshExpiringMetaTokens()

  const now = new Date().toISOString()
  const { data: posts } = await supabase.from("scheduled_posts")
    .select("*").eq("status", "pending").lte("scheduled_at", now)

  const results: any[] = []

  for (const post of posts ?? []) {
    const posted: string[] = []
    const failed: string[] = []

    for (const platform of (post.platforms ?? [])) {
      const ok = await postToPlatform(platform, post.photo_urls[0], post.caption, post.tenant_id)
      if (ok) { posted.push(platform) } else { failed.push(platform) }
    }

    await supabase.from("scheduled_posts").update({
      status: posted.length > 0 ? "posted" : "failed",
      posted_at: new Date().toISOString(),
      posted_platforms: posted,
    }).eq("id", post.id)

    // Push notification to owner
    if (posted.length > 0) {
      const platformNames = posted.map(p => p.charAt(0).toUpperCase() + p.slice(1)).join(" & ")
      await sendPushToTenant(post.tenant_id, `Your post just went live on ${platformNames} `, post.caption?.slice(0, 60))
    }

    results.push({ id: post.id, posted, failed })
  }

  return NextResponse.json({ fired: results.length, results })
}

async function postToPlatform(platform: string, photoUrl: string, caption: string, tenantId: string): Promise<boolean> {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
  try {
    const res = await fetch(`${base}/api/social/post`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${process.env.CRON_SECRET}` },
      body: JSON.stringify({ platform, imageUrl: photoUrl, caption, tenantId }),
    })
    const data = await res.json()
    return !data.error
  } catch { return false }
}

async function sendPushToTenant(tenantId: string, title: string, body: string) {
  try {
    const base = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"
    await fetch(`${base}/api/push/notify`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`, "Content-Type": "application/json" },
      body: JSON.stringify({ tenantId, title, body }),
    })
  } catch {}
}

async function refreshExpiringMetaTokens() {
  const appId     = process.env.FACEBOOK_APP_ID
  const appSecret = process.env.FACEBOOK_APP_SECRET
  if (!appId || !appSecret) return

  const in14Days = new Date(Date.now() + 14 * 24 * 3600 * 1000).toISOString()
  const { data: tenants } = await supabase
    .from("tenants")
    .select("id, meta_access_token, meta_token_expires_at")
    .not("meta_access_token", "is", null)
    .lte("meta_token_expires_at", in14Days)

  for (const tenant of tenants ?? []) {
    if (!tenant.meta_access_token) continue
    try {
      const res = await fetch(
        `https://graph.facebook.com/v19.0/oauth/access_token?grant_type=fb_exchange_token&client_id=${appId}&client_secret=${appSecret}&fb_exchange_token=${tenant.meta_access_token}`
      )
      const data = await res.json()
      if (!data.access_token) continue

      const expiresInSec = data.expires_in ?? 60 * 24 * 3600
      const newExpiry = new Date(Date.now() + expiresInSec * 1000).toISOString()

      // Also refresh the page tokens using the new user token
      const pagesRes = await fetch(
        `https://graph.facebook.com/v19.0/me/accounts?fields=id,name,access_token&access_token=${data.access_token}`
      )
      const pagesData = await pagesRes.json()
      const firstPage = pagesData.data?.[0]

      await supabase.from("tenants").update({
        meta_access_token: data.access_token,
        meta_token_expires_at: newExpiry,
        ...(firstPage?.access_token ? {
          facebook_access_token: firstPage.access_token,
          instagram_access_token: firstPage.access_token,
        } : {}),
      }).eq("id", tenant.id)
    } catch { /* non-critical, skip */ }
  }
}
