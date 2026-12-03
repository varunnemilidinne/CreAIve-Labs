import { requireAdmin, requireAdminToken } from "@/lib/admin-auth"
import { NextRequest, NextResponse } from "next/server"
import { passwordSetupLink } from "@/lib/setup-link"
import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

async function verifyAdmin(req: NextRequest) {
  return (await requireAdmin(req)).ok
}

function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#"
  let pwd = ""
  for (let i = 0; i < 12; i++) pwd += chars[Math.floor(Math.random() * chars.length)]
  return pwd
}

export async function POST(req: NextRequest) {
  try {
    if (!await verifyAdmin(req)) {
      return NextResponse.json({ error: "Admin access required" }, { status: 401 })
    }

    const {
      businessName, businessType, email, phone,
      googleReviewLink,
      features,    // { aiCalls, sms, social, reviews, rebook, brain }
      integrations // { retellApiKey, retellAgentId, twilioAccountSid, twilioAuthToken, twilioPhoneNumber, instagramAccessToken, instagramUserId, facebookAccessToken, facebookPageId }
    } = await req.json()

    if (!businessName || !email || !businessType) {
      return NextResponse.json({ error: "businessName, email, and businessType are required" }, { status: 400 })
    }

    const password = generatePassword()
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"

    // 1. Create tenant
    const { data: tenant, error: tenantError } = await supabaseAdmin
      .from("tenants")
      .insert({ name: businessName, business_type: businessType, phone: phone || null, google_review_link: googleReviewLink || null })
      .select().single()
    if (tenantError) return NextResponse.json({ error: tenantError.message }, { status: 400 })

    // 2. Create auth user with confirmed email + temp password
    const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { business_name: businessName, business_type: businessType },
    })
    if (authError) {
      await supabaseAdmin.from("tenants").delete().eq("id", tenant.id)
      return NextResponse.json({ error: authError.message }, { status: 400 })
    }

    // 3. Create profile
    const { error: profileError } = await supabaseAdmin.from("profiles").insert({
      id: authData.user.id,
      role: businessType,
      name: businessName,
      tenant_id: tenant.id,
    })
    if (profileError) {
      await supabaseAdmin.auth.admin.deleteUser(authData.user.id)
      await supabaseAdmin.from("tenants").delete().eq("id", tenant.id)
      return NextResponse.json({ error: profileError.message }, { status: 400 })
    }

    // 4. Create tenant_settings with features + integrations
    const f = features ?? {}
    const i = integrations ?? {}
    await supabaseAdmin.from("tenant_settings").upsert({
      tenant_id:              tenant.id,
      feature_ai_calls:       f.aiCalls    ?? false,
      feature_sms:            f.sms        ?? false,
      feature_social:         f.social     ?? false,
      feature_reviews:        f.reviews    ?? false,
      feature_rebook:         f.rebook     ?? false,
      feature_brain:          f.brain      ?? false,
      retell_api_key:         i.retellApiKey         || null,
      retell_agent_id:        i.retellAgentId        || null,
      twilio_account_sid:     i.twilioAccountSid     || null,
      twilio_auth_token:      i.twilioAuthToken      || null,
      twilio_phone:           i.twilioPhoneNumber    || null,
      instagram_access_token: i.instagramAccessToken || null,
      instagram_user_id:      i.instagramUserId      || null,
      facebook_access_token:  i.facebookAccessToken  || null,
      facebook_page_id:       i.facebookPageId       || null,
      google_review_link:     googleReviewLink       || null,
      updated_at:             new Date().toISOString(),
    }, { onConflict: "tenant_id" })

    // 5. Auto-provision storage bucket
    const bucketName = businessName.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 50)
    const { data: buckets } = await supabaseAdmin.storage.listBuckets()
    if (!buckets?.some((b: any) => b.name === bucketName)) {
      await supabaseAdmin.storage.createBucket(bucketName, { public: true })
    }

    // 6. Send welcome SMS via Twilio (if phone provided)
    let smsSent = false
    const setupLink = await passwordSetupLink(supabaseAdmin, email)
    if (phone) {
      try {
        const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")
        await twilioClient.messages.create({
          from: process.env.TWILIO_PHONE_NUMBER!,
          to: phone,
          body: setupLink
            ? `Welcome to CreAIveLabs!\n\nYour ${businessName} dashboard is ready.\n\nSet your password here (one-time link): ${setupLink}\n\nThen log in at ${appUrl} with ${email}.`
            : `Welcome to CreAIveLabs!\n\nYour ${businessName} dashboard is ready.\n\nGo to ${appUrl}/login, tap "Forgot password" and enter ${email} to set your password.`,
        })
        smsSent = true
      } catch (smsErr: any) {
        console.error("SMS failed:", smsErr.message)
      }
    }

    // 7. Send password reset / invite email via Supabase
    let emailSent = false
    try {
      await supabaseAdmin.auth.admin.generateLink({
        type: "magiclink",
        email,
      })
      emailSent = true
    } catch (emailErr: any) {
      console.error("Email invite failed:", emailErr.message)
    }

    return NextResponse.json({
      success: true,
      tenant: { id: tenant.id, name: businessName, businessType },
      // No password in the response: the admin sees (and can share) the one-time set-password link instead
      credentials: { email, loginUrl: appUrl, setupLink },
      smsSent,
      emailSent,
    })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
