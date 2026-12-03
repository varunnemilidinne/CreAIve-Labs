import { NextRequest, NextResponse } from "next/server"
import Retell from "retell-sdk"
import { recordEvent } from "@/lib/ops-events"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import twilio from "twilio"
import { extractCustomerProfile, upsertCustomerProfile } from "@/lib/customer-memory"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("contractor-webhook")
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

async function alertOwner(fromNumber: string, summary: string) {
  const ownerPhone = process.env.OWNER_ALERT_PHONE
  if (!ownerPhone) return
  try {
    await twilioClient.messages.create({
      body: ` Unhappy caller at your contracting business!\n\nFrom: ${fromNumber}\nSummary: ${summary || "No summary"}\n\nCall them back ASAP before they leave a bad review.`,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: ownerPhone,
    })
  } catch (err) { console.error("Alert SMS failed:", err) }
}

async function extractBooking(transcript: string) {
  if (!transcript || transcript.length < 30) return null
  try {
    const response = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 400,
      messages: [{
        role: "user",
        content: `Read this phone call transcript and extract a contractor job booking request.

Return JSON only, no explanation:
{
  "client_name": "...",
  "client_phone": "...",
  "title": "short job title e.g. Roof Repair, Kitchen Remodel",
  "preferred_date": "YYYY-MM-DD or null",
  "address": "...",
  "value": estimated job value as number or 0,
  "notes": "any extra details"
}

If no booking was made, return: null

Transcript:
${transcript.slice(0, 3000)}`
      }]
    })
    const text = (response.content[0] as any).text?.trim()
    if (!text || text === "null") return null
    return JSON.parse(text)
  } catch { return null }
}

export async function POST(req: NextRequest) {
  try {
    const raw = await req.text()
    // Retell signs every webhook. Watch mode records the result on /dashboard/ops;
    // RETELL_WEBHOOK_ENFORCE=true rejects bad signatures (same switch as /api/retell-webhook).
    const signature = req.headers.get("x-retell-signature") || ""
    const apiKey = process.env.RETELL_API_KEY?.trim() || ""
    const signatureOk = !!(signature && apiKey && (await Retell.verify(raw, apiKey, signature).catch(() => false)))
    await recordEvent({ kind: "webhook_sig", name: "retell", ok: signatureOk, meta: { hasSignature: !!signature, route: "contractor" } })
    if (!signatureOk && process.env.RETELL_WEBHOOK_ENFORCE === "true") {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }
    const body = JSON.parse(raw)
    const { event, call } = body

    if (event === "call_ended" || event === "call_analyzed") {
      await supabase.from("calls").upsert({
        call_id: call.call_id,
        from_number: call.from_number,
        to_number: call.to_number,
        duration: call.duration_ms ? Math.round(call.duration_ms / 1000) : 0,
        transcript: call.transcript ?? "",
        summary: call.call_analysis?.call_summary ?? "",
        sentiment: call.call_analysis?.user_sentiment ?? "",
        status: call.call_status,
        business_type: "contractor",
        created_at: new Date().toISOString(),
      }, { onConflict: "call_id" })

      // Complaint detection
      if (call.call_analysis?.user_sentiment === "Negative") {
        await alertOwner(call.from_number ?? "Unknown", call.call_analysis?.call_summary ?? "")
      }

      if (call.transcript) {
        const booking = await extractBooking(call.transcript)

        if (booking) {
          const { data: ownerProfile } = await supabase.from("profiles")
            .select("id").eq("role", "contractor").limit(1).single()
          const ownerId = ownerProfile?.id ?? process.env.CONTRACTOR_OWNER_USER_ID

          const { data: existing } = await supabase.from("contractor_jobs")
            .select("id").eq("client_phone", booking.client_phone ?? call.from_number)
            .gte("created_at", new Date(Date.now() - 60000).toISOString()).limit(1)

          if (!existing || existing.length === 0) {
            await supabase.from("contractor_jobs").insert([{
              user_id: ownerId,
              title: booking.title ?? "New Job Request",
              client_name: booking.client_name ?? "Phone Caller",
              client_phone: booking.client_phone ?? call.from_number,
              scheduled_date: booking.preferred_date ?? null,
              address: booking.address ?? "",
              value: booking.value ?? 0,
              notes: booking.notes ?? "",
              status: "estimate",
            }])

            // Alert store about new booking
            const storePhone = process.env.STORE_ALERT_PHONE
            if (storePhone) {
              try {
                await twilioClient.messages.create({
                  body: `New job request from AI call!\n\nClient: ${booking.client_name ?? "Unknown"}\nPhone: ${booking.client_phone ?? call.from_number}\nJob: ${booking.title ?? "New Job"}\nDate: ${booking.preferred_date ?? "TBD"}\nValue: ${booking.value ? "$" + booking.value : "TBD"}\n\nCheck your dashboard for details.`,
                  from: process.env.TWILIO_PHONE_NUMBER!,
                  to: storePhone,
                })
              } catch (err) { console.error("Booking alert SMS failed:", err) }
            }
          }
        }
      }

      // Build / update customer memory profile
      if (call.transcript && call.from_number) {
        const { data: tenant } = await supabase.from("tenants").select("id").eq("phone", call.to_number).single()
        const tenantId = tenant?.id ?? null
        const profile = await extractCustomerProfile(call.transcript, "contractor")
        if (profile) await upsertCustomerProfile(call.from_number, tenantId, "contractor", profile)
      }
    }

    return NextResponse.json({ received: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
