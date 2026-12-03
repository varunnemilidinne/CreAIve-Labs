import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import twilio from "twilio"
import { extractCustomerProfile, upsertCustomerProfile } from "@/lib/customer-memory"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("landscaping-webhook")
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

async function alertOwner(businessType: string, fromNumber: string, summary: string) {
  const ownerPhone = process.env.OWNER_ALERT_PHONE
  if (!ownerPhone) return
  try {
    await twilioClient.messages.create({
      body: ` Unhappy caller at your ${businessType}!\n\nFrom: ${fromNumber}\nSummary: ${summary || "No summary"}\n\nCall them back ASAP before they leave a bad review.`,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: ownerPhone,
    })
  } catch (err) { console.error("Alert SMS failed:", err) }
}

// Yard sizes on the owner's rate card (dashboard/landscaping/rates): small < 1/4 acre, medium 1/4-1/2 acre, large > 1/2 acre.
function yardSizeFor(sqft: number): "small" | "medium" | "large" {
  return sqft < 10890 ? "small" : sqft <= 21780 ? "medium" : "large"
}

// Price an AI-measured lawn from the owner's own rate card. No matching rate -> no price (the owner prices it).
function priceFromRateCard(rate: { price_min?: number | null; price_max?: number | null } | null | undefined) {
  const min = Number(rate?.price_min) || 0, max = Number(rate?.price_max) || 0
  if (min <= 0 && max <= 0) return null
  const lo = min > 0 ? min : max, hi = max > 0 ? max : min
  return { total: Math.round((lo + hi) / 2), label: lo === hi ? `$${lo}` : `$${lo}-$${hi}` }
}

async function extractBooking(transcript: string) {
  if (!transcript || transcript.length < 30) return null

  try {
    const response = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 400,
      messages: [{
        role: "user",
        content: `Read this phone call transcript and extract a landscaping booking request.

Return JSON only, no explanation:
{
  "client_name": "...",
  "client_phone": "...",
  "service_type": "lawn_mowing|landscaping|irrigation|cleanup|other",
  "preferred_date": "YYYY-MM-DD or null",
  "address": "...",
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
  } catch {
    return null
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { event, call } = body

    if (event === "call_ended" || event === "call_analyzed") {
      // Save call log
      await supabase.from("calls").upsert({
        call_id: call.call_id,
        from_number: call.from_number,
        to_number: call.to_number,
        duration: call.duration_ms ? Math.round(call.duration_ms / 1000) : 0,
        transcript: call.transcript ?? "",
        summary: call.call_analysis?.call_summary ?? "",
        sentiment: call.call_analysis?.user_sentiment ?? "",
        status: call.call_status,
        business_type: "landscaping",
        created_at: new Date().toISOString(),
      }, { onConflict: "call_id" })

      // Complaint detection
      if (call.call_analysis?.user_sentiment === "Negative") {
        await alertOwner("landscaping business", call.from_number ?? "Unknown", call.call_analysis?.call_summary ?? "")
      }

      // Extract booking from transcript
      if (call.transcript) {
        const booking = await extractBooking(call.transcript)

        if (booking) {
          // Find the landscaping owner by the phone number called
          const { data: ownerProfile } = await supabase.from("profiles")
            .select("id").eq("role", "landscaping").limit(1).single()
          const ownerId = ownerProfile?.id ?? process.env.LANDSCAPING_OWNER_USER_ID

          const { data: existing } = await supabase.from("landscaping_projects")
            .select("id").eq("client_phone", booking.client_phone ?? call.from_number)
            .gte("created_at", new Date(Date.now() - 60000).toISOString()).limit(1)

          if (!existing || existing.length === 0) {
            await supabase.from("landscaping_projects").insert([{
              user_id: ownerId,
              title: `${(booking.service_type ?? "other").replace("_", " ")} — ${booking.address ?? "TBD"}`,
              client_name: booking.client_name ?? "Phone Caller",
              client_phone: booking.client_phone ?? call.from_number,
              service_type: booking.service_type ?? "other",
              scheduled_date: booking.preferred_date ?? null,
              address: booking.address ?? "",
              notes: booking.notes ?? "",
              status: "scheduled",
            }])

            // Auto-measure the address and create a pending estimate
            let sqftEstimate = 0
            let satUrl = ""
            let aiNotes = ""
            if (booking.address) {
              try {
                const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? ""
                const measureRes = await fetch(`${appUrl}/api/landscaping/auto-measure`, {
                  method: "POST",
                  headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`, "Content-Type": "application/json" },
                  body: JSON.stringify({ address: booking.address }),
                })
                const measureData = await measureRes.json()
                if (measureData.ok) {
                  sqftEstimate = measureData.sqft_estimate ?? 0
                  satUrl = measureData.sat_url ?? ""
                  aiNotes = measureData.notes ?? ""
                }
              } catch (err) { console.error("Auto-measure in webhook failed:", err) }
            }

            // Find tenant_id for this landscaping owner
            const { data: tenantRow } = await supabase.from("tenants").select("id,name").eq("phone", call.to_number).single()
            const tenantId = tenantRow?.id ?? null
            const businessName = tenantRow?.name ?? "Landscaping Team"

            // Price from the owner's rate card for this service and yard size (never a fixed default rate)
            const serviceName = (booking.service_type ?? "lawn_mowing").replace(/_/g, " ")
            const serviceLabel = serviceName.replace(/\b\w/g, (c: string) => c.toUpperCase())
            let priced: ReturnType<typeof priceFromRateCard> = null
            let rateNote = ""
            if (tenantId && sqftEstimate > 0) {
              const size = yardSizeFor(sqftEstimate)
              const { data: rateRows } = await supabase.from("landscaping_quote_rates").select("price_min,price_max")
                .eq("tenant_id", tenantId).eq("service_type", serviceName).eq("yard_size", size).limit(1)
              priced = priceFromRateCard(rateRows?.[0])
              rateNote = priced ? `Priced from your rate card: ${serviceName}, ${size} yard ${priced.label}`
                                : `No rate set for ${serviceName}, ${size} yard: add a price before sending`
            }

            // Save pending estimate to contractor_quotes
            if (booking.address) {
              const crypto = await import("crypto")
              const token = crypto.randomBytes(16).toString("hex")
              const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? ""
              const customerPhone = booking.client_phone ?? call.from_number ?? ""
              const isEmail = customerPhone.includes("@")

              await supabase.from("contractor_quotes").insert({
                tenant_id: tenantId,
                token,
                business_name: businessName,
                customer_name: booking.client_name ?? "Phone Caller",
                customer_email: isEmail ? customerPhone : null,
                customer_phone: isEmail ? null : customerPhone,
                address: booking.address,
                area_sqft: sqftEstimate || null,
                services: priced ? [{ service: serviceLabel, sqft: sqftEstimate, ratePerSqft: priced.total / sqftEstimate }] : [],
                total: priced ? priced.total : 0,
                notes: [booking.notes, aiNotes, rateNote].filter(Boolean).join(" | ") || null,
                map_image_url: satUrl || null,
                status: "pending_review",
              })

              // Push notification to owner app
              try {
                await fetch(`${appUrl}/api/push/notify`, {
                  method: "POST",
                  headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`, "Content-Type": "application/json" },
                  body: JSON.stringify({
                    tenant_id: tenantId,
                    title: " New Estimate Request",
                    body: `${booking.client_name ?? "Customer"} called — ${booking.address}${sqftEstimate > 0 ? ` — AI: ~${sqftEstimate.toLocaleString()} sq ft` : ""}`,
                    url: "/dashboard/landscaping/estimates",
                  }),
                })
              } catch (err) { console.error("Push notify failed:", err) }
            }

            // SMS alert to owner
            const storePhone = process.env.STORE_ALERT_PHONE
            if (storePhone) {
              try {
                const sqftLine = sqftEstimate > 0 ? `\nAI Measured: ~${sqftEstimate.toLocaleString()} sq ft` : ""
                await twilioClient.messages.create({
                  body: ` New estimate request from AI call!\n\nClient: ${booking.client_name ?? "Unknown"}\nPhone: ${booking.client_phone ?? call.from_number}\nService: ${(booking.service_type ?? "other").replace("_", " ")}\nDate: ${booking.preferred_date ?? "TBD"}\nAddress: ${booking.address ?? "TBD"}${sqftLine}\n\nOpen app → Estimates to review & send.`,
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
        const profile = await extractCustomerProfile(call.transcript, "landscaping")
        if (profile) await upsertCustomerProfile(call.from_number, tenantId, "landscaping", profile)
      }
    }

    return NextResponse.json({ received: true })
  } catch (err: any) {
    console.error("Landscaping webhook error:", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
