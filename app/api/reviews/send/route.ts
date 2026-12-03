import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"
import { canSend, appendStop } from "@/lib/sms-guard"
import { requireAuth } from "@/lib/api-auth"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000",
  process.env.TWILIO_AUTH_TOKEN || "placeholder-token"
)

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { phone, customerName, petName, businessName, googleReviewLink, businessType, jobId } = await req.json()

    if (!phone) return NextResponse.json({ error: "Phone required" }, { status: 400 })

    const guard = await canSend(phone)
    if (!guard.ok) return NextResponse.json({ skipped: true, reason: guard.reason })

    // Check if review already sent for this job
    if (jobId) {
      const { data: existing } = await supabase.from("review_requests")
        .select("id").eq("job_id", jobId).limit(1)
      if (existing && existing.length > 0) {
        return NextResponse.json({ message: "Review already sent" })
      }
    }

    const petLine = petName ? ` We hope ${petName} is feeling fresh and fabulous!` : ""
    const message = appendStop(`Hi ${customerName || "there"}! Thank you for visiting ${businessName || "us"} today.${petLine} We'd love to hear about your experience — could you leave us a quick review? It means the world to us!\n\n${googleReviewLink}`)

    await twilioClient.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: phone,
    })

    // Log the review request
    await supabase.from("review_requests").insert([{
      job_id: jobId ?? null,
      customer_phone: phone,
      customer_name: customerName ?? "",
      pet_name: petName ?? "",
      business_type: businessType ?? "grooming",
      business_name: businessName ?? "",
      sent_at: new Date().toISOString(),
    }])

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
