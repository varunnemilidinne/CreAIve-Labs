import { requireAdmin, requireAdminToken } from "@/lib/admin-auth"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

async function verifyAdmin(req: NextRequest) {
  return (await requireAdmin(req)).ok
}

function toState(row: Record<string, any>) {
  return {
    instagramAccessToken: row.instagram_access_token ?? "",
    instagramUserId:      row.instagram_user_id       ?? "",
    facebookAccessToken:  row.facebook_access_token   ?? "",
    facebookPageId:       row.facebook_page_id        ?? "",
    tiktokAccessToken:    row.tiktok_access_token      ?? "",
    retellApiKey:         row.retell_api_key           ?? "",
    retellAgentId:        row.retell_agent_id          ?? "",
    retellFromNumber:     row.retell_from_number       ?? "",
    googleBusinessId:     row.google_profile_id        ?? "",
    googleAccessToken:    row.google_oauth_token       ?? "",
    googleReviewLink:     row.google_review_link       ?? "",
    twilioAccountSid:     row.twilio_account_sid       ?? "",
    twilioAuthToken:      row.twilio_auth_token        ?? "",
    twilioPhoneNumber:    row.twilio_phone             ?? "",
    enableAICalls:        row.feature_ai_calls         ?? false,
    enableSMS:            row.feature_sms              ?? false,
    enableSocial:         row.feature_social           ?? false,
    enableReviews:        row.feature_reviews          ?? false,
    enableRebook:         row.feature_rebook           ?? false,
    enableBrain:          row.feature_brain            ?? false,
  }
}

// GET /api/admin/setup?tenantId=...
export async function GET(req: NextRequest) {
  try {
    if (!await verifyAdmin(req)) {
      return NextResponse.json({ error: "Admin access required" }, { status: 401 })
    }

    const tenantId = req.nextUrl.searchParams.get("tenantId")
    if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 })

    const { data, error } = await supabaseAdmin
      .from("tenant_settings")
      .select("*")
      .eq("tenant_id", tenantId)
      .single()

    if (error && error.code !== "PGRST116") {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }

    return NextResponse.json({ settings: data ? toState(data) : null })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// POST /api/admin/setup — upsert tenant settings
export async function POST(req: NextRequest) {
  try {
    if (!await verifyAdmin(req)) {
      return NextResponse.json({ error: "Admin access required" }, { status: 401 })
    }

    const body = await req.json()
    const { tenantId, settings } = body
    if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 })
    const s = settings ?? {}

    // If a password reset was requested, apply it first
    if (s.newPassword && s.newPassword.length >= 8) {
      const { data: profile } = await supabaseAdmin
        .from("profiles")
        .select("id")
        .eq("tenant_id", tenantId)
        .single()
      if (profile?.id) {
        const { error: pwErr } = await supabaseAdmin.auth.admin.updateUserById(profile.id, { password: s.newPassword })
        if (pwErr) return NextResponse.json({ error: `Password reset failed: ${pwErr.message}` }, { status: 400 })
      }
    }

    const payload = {
      tenant_id:              tenantId,
      instagram_access_token: s.instagramAccessToken  ?? null,
      instagram_user_id:      s.instagramUserId        ?? null,
      facebook_access_token:  s.facebookAccessToken    ?? null,
      facebook_page_id:       s.facebookPageId         ?? null,
      tiktok_access_token:    s.tiktokAccessToken      ?? null,
      retell_api_key:         s.retellApiKey           ?? null,
      retell_agent_id:        s.retellAgentId          ?? null,
      retell_from_number:     s.retellFromNumber       ?? null,
      google_profile_id:      s.googleBusinessId       ?? null,
      google_oauth_token:     s.googleAccessToken      ?? null,
      google_review_link:     s.googleReviewLink       ?? null,
      twilio_account_sid:     s.twilioAccountSid       ?? null,
      twilio_auth_token:      s.twilioAuthToken        ?? null,
      twilio_phone:           s.twilioPhoneNumber      ?? null,
      feature_ai_calls:       s.enableAICalls          ?? false,
      feature_sms:            s.enableSMS              ?? false,
      feature_social:         s.enableSocial           ?? false,
      feature_reviews:        s.enableReviews          ?? false,
      feature_rebook:         s.enableRebook           ?? false,
      feature_brain:          s.enableBrain            ?? false,
      updated_at:             new Date().toISOString(),
    }

    const { error } = await supabaseAdmin
      .from("tenant_settings")
      .upsert(payload, { onConflict: "tenant_id" })

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    // Auto-provision storage bucket named after the business
    const { data: tenant } = await supabaseAdmin.from("tenants").select("name").eq("id", tenantId).single()
    if (tenant?.name) {
      const bucketName = tenant.name.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 50)
      const { data: buckets } = await supabaseAdmin.storage.listBuckets()
      if (!buckets?.some(b => b.name === bucketName)) {
        await supabaseAdmin.storage.createBucket(bucketName, { public: true })
      }
    }

    return NextResponse.json({ success: true, provisioned: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
