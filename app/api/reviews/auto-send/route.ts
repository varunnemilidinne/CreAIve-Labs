import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"
import { canSend, appendStop } from "@/lib/sms-guard"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000",
  process.env.TWILIO_AUTH_TOKEN || "placeholder-token"
)

async function sendReviewSMS(phone: string, customerName: string, petName: string, businessName: string, googleLink: string, jobId: string, businessType: string) {
  // Check if already sent
  const { data: existing } = await supabase.from("review_requests")
    .select("id").eq("job_id", jobId).limit(1)
  if (existing && existing.length > 0) return

  const guard = await canSend(phone)
  if (!guard.ok) return

  const petLine = petName ? ` We hope ${petName} is feeling fresh and fabulous!` : ""
  const message = appendStop(`Hi ${customerName || "there"}! Thank you for visiting ${businessName} today.${petLine} We'd love your feedback — leave us a quick review!\n\n${googleLink}`)

  try {
    await twilioClient.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: phone,
    })

    await supabase.from("review_requests").insert([{
      job_id: jobId,
      customer_phone: phone,
      customer_name: customerName,
      pet_name: petName,
      business_type: businessType,
      business_name: businessName,
      sent_at: new Date().toISOString(),
    }])
  } catch (err) {
    console.error("SMS failed for", phone, err)
  }
}

export async function GET(req: NextRequest) {
  // Verify cron secret
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()

  let sent = 0

  // --- LANDSCAPING --- completed projects in last 2-4 hours
  const { data: lsJobs } = await supabase.from("landscaping_projects")
    .select("*")
    .eq("status", "completed")
    .gte("updated_at", twentyFourHoursAgo)
    .lte("updated_at", twoHoursAgo)

  for (const job of lsJobs ?? []) {
    if (!job.client_phone) continue
    await sendReviewSMS(
      job.client_phone,
      job.client_name,
      "",
      "LawnAI",
      process.env.LANDSCAPING_GOOGLE_REVIEW_LINK ?? "https://g.page/r/review",
      job.id,
      "landscaping"
    )
    sent++
  }

  // --- CONTRACTOR --- completed jobs in last 2-4 hours
  const { data: ctJobs } = await supabase.from("contractor_jobs")
    .select("*")
    .eq("status", "completed")
    .gte("updated_at", twentyFourHoursAgo)
    .lte("updated_at", twoHoursAgo)

  for (const job of ctJobs ?? []) {
    if (!job.client_phone) continue
    await sendReviewSMS(
      job.client_phone,
      job.client_name,
      "",
      "HomePro",
      process.env.CONTRACTOR_GOOGLE_REVIEW_LINK ?? "https://g.page/r/review",
      job.id,
      "contractor"
    )
    sent++
  }

  // --- RESTAURANT --- completed orders in last 2-4 hours
  const { data: orders } = await supabase.from("orders")
    .select("*")
    .eq("status", "completed")
    .gte("updated_at", twentyFourHoursAgo)
    .lte("updated_at", twoHoursAgo)

  for (const order of orders ?? []) {
    if (!order.customer_phone) continue
    await sendReviewSMS(
      order.customer_phone,
      "there",
      "",
      order.restaurant_name ?? "Restaurant",
      process.env.RESTAURANT_GOOGLE_REVIEW_LINK ?? "https://g.page/r/review",
      order.id,
      "restaurant"
    )
    sent++
  }

  return NextResponse.json({ success: true, sent })
}
