import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

export async function POST(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { platform } = await req.json()

  const clearMap: Record<string, object> = {
    instagram: { instagram_user_id: null, instagram_access_token: null },
    facebook:  { facebook_page_id: null, facebook_access_token: null },
    tiktok:    { tiktok_access_token: null },
    meta:      { meta_access_token: null, meta_ad_account_id: null, meta_ad_account_name: null, facebook_page_id: null, facebook_access_token: null, instagram_user_id: null, instagram_access_token: null },
  }

  const fields = clearMap[platform]
  if (!fields) return NextResponse.json({ error: "Unknown platform" }, { status: 400 })

  await supabase.from("tenants").update(fields).eq("id", auth.tenantId)
  return NextResponse.json({ ok: true })
}
