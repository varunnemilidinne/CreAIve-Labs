import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

async function getCredentials(token: string) {
  const { data: { user } } = await supabaseAdmin.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", user.id).single()
  if (!profile?.tenant_id) return null
  const { data } = await supabaseAdmin
    .from("tenants")
    .select("instagram_user_id,instagram_access_token,facebook_page_id,facebook_access_token,tiktok_access_token")
    .eq("id", profile.tenant_id)
    .single()
  return data ?? null
}

async function getCredentialsByTenantId(tenantId: string) {
  const { data } = await supabaseAdmin
    .from("tenants")
    .select("instagram_user_id,instagram_access_token,facebook_page_id,facebook_access_token,tiktok_access_token")
    .eq("id", tenantId)
    .single()
  return data ?? null
}

async function postInstagram(imageUrl: string, caption: string, creds: any): Promise<string | null> {
  const token  = creds?.instagram_access_token || process.env.INSTAGRAM_ACCESS_TOKEN
  const userId = creds?.instagram_user_id      || process.env.INSTAGRAM_USER_ID
  if (!token || !userId) return "Instagram not connected — tap Sync from Facebook in Content Studio"
  try {
    const create = await fetch(`https://graph.facebook.com/v19.0/${userId}/media`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image_url: imageUrl, caption, access_token: token }),
    }).then(r => r.json())
    if (!create.id) return create.error?.message ?? "Instagram container creation failed"
    const publish = await fetch(`https://graph.facebook.com/v19.0/${userId}/media_publish`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creation_id: create.id, access_token: token }),
    }).then(r => r.json())
    return publish.id ? null : (publish.error?.message ?? "Instagram publish failed")
  } catch (e: any) { return e.message }
}

async function postFacebook(imageUrl: string, caption: string, creds: any): Promise<string | null> {
  const token  = creds?.facebook_access_token || process.env.FACEBOOK_ACCESS_TOKEN
  const pageId = creds?.facebook_page_id      || process.env.FACEBOOK_PAGE_ID
  if (!token || !pageId) return "Facebook not connected — tap Sync from Facebook in Content Studio"
  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/${pageId}/photos`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: imageUrl, caption, access_token: token }),
    }).then(r => r.json())
    return res.id ? null : (res.error?.message ?? "Facebook post failed")
  } catch (e: any) { return e.message }
}

async function postTikTok(imageUrl: string, caption: string, creds: any): Promise<string | null> {
  const token = creds?.tiktok_access_token || process.env.TIKTOK_ACCESS_TOKEN
  if (!token) return "TikTok not connected — tap Connect TikTok in Content Studio"
  try {
    const res = await fetch("https://open.tiktokapis.com/v2/post/publish/content/init/", {
      method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        post_info: { title: caption.slice(0, 150), privacy_level: "PUBLIC_TO_EVERYONE", disable_duet: false, disable_comment: false, disable_stitch: false },
        source_info: { source: "PULL_FROM_URL", photo_cover_index: 1, photo_images: [imageUrl] },
        post_mode: "DIRECT_POST", media_type: "PHOTO",
      }),
    }).then(r => r.json())
    return res.data?.publish_id ? null : (res.error?.message ?? "TikTok post failed")
  } catch (e: any) { return e.message }
}

export async function POST(req: NextRequest) {
  try {
    const { platform, imageUrl, caption, tenantId } = await req.json()
    if (!platform || !imageUrl) return NextResponse.json({ error: "platform and imageUrl required" }, { status: 400 })

    const authHeader = req.headers.get("authorization") ?? ""
    const isCron = authHeader === `Bearer ${process.env.CRON_SECRET}`

    let creds: any = null
    if (isCron) {
      if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 })
      creds = await getCredentialsByTenantId(tenantId)
    } else {
      const token = authHeader.replace("Bearer ", "")
      if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      const { data: { user } } = await supabaseAdmin.auth.getUser(token)
      if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
      if (tenantId) {
        const { data: profile } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", user.id).single()
        if (profile?.tenant_id !== tenantId) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
        creds = await getCredentialsByTenantId(tenantId)
      } else {
        creds = await getCredentials(token)
      }
    }

    let err: string | null = null
    if      (platform === "instagram") err = await postInstagram(imageUrl, caption ?? "", creds)
    else if (platform === "facebook")  err = await postFacebook(imageUrl, caption ?? "", creds)
    else if (platform === "tiktok")    err = await postTikTok(imageUrl, caption ?? "", creds)
    else err = `Unknown platform: ${platform}`

    if (err) return NextResponse.json({ error: err })
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
