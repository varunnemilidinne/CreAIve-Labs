import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

export async function GET(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ instagram: false, facebook: false, tiktok: false })

    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    if (!user) return NextResponse.json({ instagram: false, facebook: false, tiktok: false })

    const { data: profile } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", user.id).single()
    if (!profile?.tenant_id) return NextResponse.json({ instagram: false, facebook: false, tiktok: false })

    const { data: tenant } = await supabaseAdmin
      .from("tenants")
      .select("instagram_user_id, instagram_access_token, facebook_page_id, facebook_access_token, tiktok_access_token, meta_access_token")
      .eq("id", profile.tenant_id)
      .single()

    const metaConnected = !!(tenant?.meta_access_token)
    return NextResponse.json({
      instagram: !!(tenant?.instagram_user_id && tenant?.instagram_access_token),
      facebook:  !!(tenant?.facebook_page_id && tenant?.facebook_access_token) || metaConnected,
      tiktok:    !!(tenant?.tiktok_access_token),
    })
  } catch {
    return NextResponse.json({ instagram: false, facebook: false, tiktok: false })
  }
}
