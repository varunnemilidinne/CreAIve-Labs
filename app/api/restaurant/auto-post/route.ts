import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

async function getTenantSocial(authToken: string) {
  const { data: { user } } = await supabaseAdmin.auth.getUser(authToken)
  if (!user) return null
  const { data: profile } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", user.id).single()
  if (!profile?.tenant_id) return null
  const { data: tenant } = await supabaseAdmin
    .from("tenants")
    .select("instagram_user_id, instagram_access_token, facebook_page_id, facebook_access_token, tiktok_access_token")
    .eq("id", profile.tenant_id)
    .single()
  return tenant ?? null
}

async function postInstagram(userId: string, token: string, photoUrl: string, caption: string): Promise<boolean> {
  try {
    const containerRes = await fetch(
      `https://graph.facebook.com/v19.0/${userId}/media?image_url=${encodeURIComponent(photoUrl)}&caption=${encodeURIComponent(caption)}&access_token=${token}`,
      { method: "POST" }
    )
    const container = await containerRes.json()
    if (!container.id) return false
    const publishRes = await fetch(
      `https://graph.facebook.com/v19.0/${userId}/media_publish?creation_id=${container.id}&access_token=${token}`,
      { method: "POST" }
    )
    const pub = await publishRes.json()
    return !!pub.id
  } catch { return false }
}

async function postFacebook(pageId: string, token: string, photoUrl: string, caption: string): Promise<boolean> {
  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/${pageId}/photos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: photoUrl, caption, access_token: token }),
    })
    const data = await res.json()
    return !!data.id
  } catch { return false }
}

async function postTikTok(token: string, photoUrl: string, caption: string): Promise<boolean> {
  try {
    const res = await fetch("https://open.tiktokapis.com/v2/post/publish/content/init/", {
      method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        post_info: { title: caption.slice(0, 150), privacy_level: "PUBLIC_TO_EVERYONE" },
        source_info: { source: "PULL_FROM_URL", photo_images: [photoUrl], photo_cover_index: 0 },
        media_type: "PHOTO",
      }),
    })
    const data = await res.json()
    return data.error?.code === "ok"
  } catch { return false }
}

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { photoUrl, caption, recordId } = await req.json()

    const creds = await getTenantSocial(token)
    const results: Record<string, boolean | "skipped"> = {
      instagram: "skipped",
      facebook: "skipped",
      tiktok: "skipped",
    }

    const tasks: Promise<void>[] = []

    if (creds?.instagram_user_id && creds?.instagram_access_token) {
      tasks.push(postInstagram(creds.instagram_user_id, creds.instagram_access_token, photoUrl, caption).then(ok => { results.instagram = ok }))
    }
    if (creds?.facebook_page_id && creds?.facebook_access_token) {
      tasks.push(postFacebook(creds.facebook_page_id, creds.facebook_access_token, photoUrl, caption).then(ok => { results.facebook = ok }))
    }
    if (creds?.tiktok_access_token) {
      tasks.push(postTikTok(creds.tiktok_access_token, photoUrl, caption).then(ok => { results.tiktok = ok }))
    }

    await Promise.all(tasks)

    if (recordId) {
      const updates: Record<string, boolean> = {}
      if (results.instagram === true) updates.ig_posted = true
      if (results.facebook === true) updates.fb_posted = true
      if (results.tiktok === true) updates.tiktok_posted = true
      if (Object.keys(updates).length > 0) {
        await supabaseAdmin.from("restaurant_photos").update(updates).eq("id", recordId)
      }
    }

    return NextResponse.json({ results })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
