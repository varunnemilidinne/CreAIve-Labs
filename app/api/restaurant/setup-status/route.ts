import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

async function getTenantId(token: string): Promise<string | null> {
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return null
  const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).single()
  return profile?.tenant_id ?? null
}

export async function GET(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const tenantId = await getTenantId(token)
  if (!tenantId) return NextResponse.json({ error: "No tenant" }, { status: 401 })

  const [
    tenantRes,
    settingsRes,
    menuRes,
    staffRes,
    tablesRes,
    inventoryRes,
  ] = await Promise.all([
    supabase.from("tenants").select("name, phone, store_address, google_review_link, meta_access_token, facebook_access_token, facebook_page_id, instagram_access_token, instagram_user_id, tiktok_access_token").eq("id", tenantId).maybeSingle(),
    supabase.from("tenant_settings").select("tiktok_access_token, instagram_access_token, facebook_access_token, google_profile_id, twilio_account_sid, feature_reviews, feature_sms, feature_social, feature_ai_calls, feature_brain").eq("tenant_id", tenantId).maybeSingle(),
    supabase.from("menu_items").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("restaurant_tables").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
    supabase.from("inventory").select("id", { count: "exact", head: true }).eq("tenant_id", tenantId),
  ])

  const tenant = tenantRes.data
  const settings = settingsRes.data

  return NextResponse.json({
    hasStoreAddress: !!tenant?.store_address,
    hasRetellPhone: !!tenant?.phone,
    hasGoogleReviewLink: !!tenant?.google_review_link,
    menuItemCount: menuRes.count ?? 0,
    staffCount: Math.max(0, (staffRes.count ?? 1) - 1), // subtract owner
    tableCount: tablesRes.count ?? 0,
    inventoryCount: inventoryRes.count ?? 0,
    hasTikTok: !!(tenant?.tiktok_access_token || settings?.tiktok_access_token),
    hasInstagram: !!(tenant?.instagram_access_token || tenant?.instagram_user_id || settings?.instagram_access_token),
    hasFacebook: !!(tenant?.facebook_access_token || tenant?.meta_access_token || settings?.facebook_access_token),
    hasGoogle: !!settings?.google_profile_id,
    hasTwilio: !!settings?.twilio_account_sid,
    featureReviews: settings?.feature_reviews ?? false,
    featureSms: settings?.feature_sms ?? false,
    featureSocial: settings?.feature_social ?? false,
    featureAiCalls: settings?.feature_ai_calls ?? false,
    featureBrain: settings?.feature_brain ?? false,
  })
}
