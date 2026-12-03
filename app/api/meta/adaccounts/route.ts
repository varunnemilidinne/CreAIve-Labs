import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// GET — check connection status + ad account info
export async function GET(req: NextRequest) {
  const auth = await requireAuth(req)
  if (!auth?.tenantId) return NextResponse.json({ connected: false })

  const { data } = await supabase.from("tenants")
    .select("meta_access_token,meta_ad_account_id,meta_ad_account_name,meta_connected_at,facebook_page_id,facebook_access_token,instagram_user_id,instagram_access_token,tiktok_access_token,meta_token_expires_at")
    .eq("id", auth.tenantId).single()

  if (!data?.meta_access_token) return NextResponse.json({ connected: false })

  // Verify token is still valid
  const check = await fetch(`https://graph.facebook.com/v19.0/me?access_token=${data.meta_access_token}`)
  const checkData = await check.json()
  if (checkData.error) {
    await supabase.from("tenants").update({ meta_access_token: null }).eq("id", auth.tenantId)
    return NextResponse.json({ connected: false })
  }

  return NextResponse.json({
    connected: true,
    adAccountId: data.meta_ad_account_id,
    adAccountName: data.meta_ad_account_name,
    connectedAt: data.meta_connected_at,
    userName: checkData.name,
    facebookPageId: data.facebook_page_id,
    instagramUserId: data.instagram_user_id,
    instagramConnected: !!data.instagram_user_id,
    tiktokConnected: !!data.tiktok_access_token,
    tokenExpiresAt: data.meta_token_expires_at,
  })
}
