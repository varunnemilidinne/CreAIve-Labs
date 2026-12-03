import { createClient } from "@supabase/supabase-js"
import { canSend, appendStop } from "@/lib/sms-guard"

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

export async function sendAutoReviewSMS({
  tenantId,
  jobId,
  customerPhone,
  customerName,
  petName,
  businessType,
}: {
  tenantId: string
  jobId: string
  customerPhone: string
  customerName?: string
  petName?: string
  businessType: string
}): Promise<{ sent: boolean; reason: string }> {
  // Dedup: never send twice for the same job
  const { data: existing } = await supabaseAdmin.from("review_requests")
    .select("id").eq("job_id", jobId).limit(1)
  if (existing && existing.length > 0) return { sent: false, reason: "already sent" }

  // Check feature flag + Twilio credentials
  const { data: settings } = await supabaseAdmin.from("tenant_settings")
    .select("feature_reviews, twilio_account_sid, twilio_auth_token, twilio_phone")
    .eq("tenant_id", tenantId).single()

  if (!settings?.feature_reviews) return { sent: false, reason: "feature_reviews disabled" }

  const sid      = settings.twilio_account_sid  || process.env.TWILIO_ACCOUNT_SID
  const authTok  = settings.twilio_auth_token   || process.env.TWILIO_AUTH_TOKEN
  const fromNum  = settings.twilio_phone        || process.env.TWILIO_PHONE_NUMBER

  if (!sid || !authTok || !fromNum) return { sent: false, reason: "twilio not configured" }

  // Load business name + review link
  const { data: tenant } = await supabaseAdmin.from("tenants")
    .select("name, google_review_link").eq("id", tenantId).single()

  const businessName = tenant?.name || "us"
  const reviewLink   = tenant?.google_review_link
  if (!reviewLink) return { sent: false, reason: "no google review link set" }

  const cleanPhone = customerPhone.replace(/[\s\-\(\)]/g, "")
  if (!/^\+?\d{7,}$/.test(cleanPhone)) return { sent: false, reason: `invalid phone: ${cleanPhone}` }

  const guard = await canSend(cleanPhone)
  if (!guard.ok) return { sent: false, reason: guard.reason! }

  const name    = customerName || "there"
  const petLine = petName ? ` We hope ${petName} enjoyed their time with us!` : ""
  const message = appendStop(businessType === "restaurant"
    ? `Hi ${name}! Thank you for dining at ${businessName} today. We'd love to hear your feedback — could you leave us a quick review? It means the world to us!\n\n${reviewLink}`
    : `Hi ${name}! Thank you for visiting ${businessName} today.${petLine} We'd love to hear about your experience — a quick review means the world to us!\n\n${reviewLink}`)

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const twilio = require("twilio")
    const client = twilio(sid, authTok)
    await client.messages.create({ body: message, from: fromNum, to: cleanPhone })

    await supabaseAdmin.from("review_requests").insert([{
      tenant_id:     tenantId,
      job_id:        jobId,
      customer_phone: cleanPhone,
      customer_name:  customerName ?? "",
      business_type:  businessType,
      business_name:  businessName,
      google_link:    reviewLink,
      sent_at:        new Date().toISOString(),
    }])

    return { sent: true, reason: "sent" }
  } catch (err: any) {
    return { sent: false, reason: err.message }
  }
}
