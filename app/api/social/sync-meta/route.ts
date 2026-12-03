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

  const { data: tenant } = await supabase
    .from("tenants")
    .select("meta_access_token")
    .eq("id", auth.tenantId)
    .single()

  if (!tenant?.meta_access_token) {
    return NextResponse.json({ error: "Meta not connected" }, { status: 400 })
  }

  const accessToken: string = tenant.meta_access_token

  const pagesRes = await fetch(`https://graph.facebook.com/v19.0/me/accounts?fields=id,name,access_token&access_token=${accessToken}`)
  const pagesData = await pagesRes.json()
  const firstPage = pagesData.data?.[0]
  const fbPageId: string | null = firstPage?.id ?? null
  const fbPageToken: string | null = firstPage?.access_token ?? null
  const facebookPageName: string | null = firstPage?.name ?? null

  let igUserId: string | null = null
  if (fbPageId && fbPageToken) {
    const igRes = await fetch(`https://graph.facebook.com/v19.0/${fbPageId}?fields=instagram_business_account&access_token=${fbPageToken}`)
    const igData = await igRes.json()
    igUserId = igData.instagram_business_account?.id ?? null
  }

  await supabase.from("tenants").update({
    facebook_page_id: fbPageId,
    facebook_access_token: fbPageToken,
    instagram_user_id: igUserId,
    instagram_access_token: fbPageToken,
  }).eq("id", auth.tenantId)

  return NextResponse.json({
    facebook: !!fbPageId,
    instagram: !!igUserId,
    facebookPageName,
    instagramConnected: !!igUserId,
  })
}
