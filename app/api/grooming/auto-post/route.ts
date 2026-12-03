import { NextRequest, NextResponse } from "next/server"
import { isPlatformAdmin } from "@/lib/api-session"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

async function postInstagram(photoUrl: string, caption: string): Promise<boolean> {
  const token = process.env.INSTAGRAM_ACCESS_TOKEN
  const userId = process.env.INSTAGRAM_USER_ID
  if (!token || !userId) return false
  try {
    const create = await fetch(`https://graph.instagram.com/v19.0/${userId}/media`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image_url: photoUrl, caption, access_token: token }),
    }).then(r => r.json())
    if (!create.id) return false
    const publish = await fetch(`https://graph.instagram.com/v19.0/${userId}/media_publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ creation_id: create.id, access_token: token }),
    }).then(r => r.json())
    return !!publish.id
  } catch { return false }
}

async function postFacebook(photoUrl: string, caption: string): Promise<boolean> {
  const token = process.env.FACEBOOK_ACCESS_TOKEN
  const pageId = process.env.FACEBOOK_PAGE_ID
  if (!token || !pageId) return false
  try {
    const res = await fetch(`https://graph.facebook.com/v19.0/${pageId}/photos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: photoUrl, caption, access_token: token }),
    }).then(r => r.json())
    return !!res.id
  } catch { return false }
}

async function postTikTok(photoUrl: string, caption: string): Promise<boolean> {
  const token = process.env.TIKTOK_ACCESS_TOKEN
  if (!token) return false
  try {
    // TikTok Content Posting API — photo posts
    const res = await fetch("https://open.tiktokapis.com/v2/post/publish/content/init/", {
      method: "POST",
      headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
      body: JSON.stringify({
        post_info: { title: caption.slice(0, 150), privacy_level: "PUBLIC_TO_EVERYONE", disable_duet: false, disable_comment: false, disable_stitch: false },
        source_info: { source: "PULL_FROM_URL", photo_cover_index: 1, photo_images: [photoUrl] },
        post_mode: "DIRECT_POST",
        media_type: "PHOTO",
      }),
    }).then(r => r.json())
    return res.data?.publish_id != null
  } catch { return false }
}

export async function POST(req: NextRequest) {
  // Uses the platform's own social accounts (env tokens), so only platform admins may post
  if (!isPlatformAdmin(req)) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  try {
    const { photoUrl, caption, recordId, platforms = ["instagram", "facebook"] } = await req.json()
    if (!photoUrl || !recordId) {
      return NextResponse.json({ error: "photoUrl and recordId required" }, { status: 400 })
    }

    const results: Record<string, boolean> = {}

    await Promise.all(
      (platforms as string[]).map(async (platform) => {
        if (platform === "instagram") results.instagram = await postInstagram(photoUrl, caption ?? "")
        if (platform === "facebook")  results.facebook  = await postFacebook(photoUrl, caption ?? "")
        if (platform === "tiktok")    results.tiktok    = await postTikTok(photoUrl, caption ?? "")
      })
    )

    // Update DB record with which platforms succeeded
    const update: Record<string, boolean> = {}
    if ("instagram" in results) update.ig_posted = results.instagram
    if ("facebook"  in results) update.fb_posted = results.facebook
    if ("tiktok"    in results) update.tiktok_posted = results.tiktok

    if (Object.keys(update).length > 0) {
      await supabase.from("grooming_photos").update(update).eq("id", recordId)
    }

    return NextResponse.json({ success: true, results })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
