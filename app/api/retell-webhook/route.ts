import { sendToTenantOwners } from "@/lib/push"
import { handleOSCall } from "@/lib/os/intake"
import { publishedBlueprint } from "@/lib/os/server"
import { NextRequest, NextResponse } from "next/server"
import { recordEvent, withSpan } from "@/lib/ops-events"
import Retell from "retell-sdk"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import twilio from "twilio"
import { createCloverOrder } from "@/lib/pos/clover"
import { restaurants } from "@/lib/restaurants"
import { groomers } from "@/lib/groomers"
import { extractCustomerProfile, upsertCustomerProfile } from "@/lib/customer-memory"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("retell-webhook")
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

function resolveDate(dateStr: string): string {
  if (!dateStr) return dateStr
  const lower = dateStr.toLowerCase().trim()
  const today = new Date()
  const fmt = (d: Date) => d.toISOString().split("T")[0]
  if (lower === "today") return fmt(today)
  if (lower === "tomorrow") { const d = new Date(today); d.setDate(today.getDate() + 1); return fmt(d) }
  const days = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"]
  const idx = days.indexOf(lower)
  if (idx >= 0) {
    const diff = (idx - today.getDay() + 7) % 7
    const d = new Date(today); d.setDate(today.getDate() + (diff === 0 ? 7 : diff)); return fmt(d)
  }
  const d = new Date(dateStr)
  return isNaN(d.getTime()) ? dateStr : fmt(d)
}

function normalizePhone(phone: string): string {
  if (!phone) return phone
  const digits = phone.replace(/\D/g, "")
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`
  if (digits.length === 10) return `+1${digits}`
  return `+${digits}`
}

async function getTenant(phone: string) {
  const normalized = normalizePhone(phone)
  const { data } = await supabase
    .from("tenants")
    .select("id, name, business_type, clover_merchant_id, clover_api_token, clover_sandbox")
    .or(`phone.eq.${phone},phone.eq.${normalized}`)
    .limit(1)
    .single()
  return data ?? null
}

async function alertOwner(businessType: string, fromNumber: string, sentiment: string, summary: string) {
  const ownerPhone = process.env.OWNER_ALERT_PHONE
  if (!ownerPhone) return
  const message = ` Unhappy caller at your ${businessType}!\n\nFrom: ${fromNumber}\nSentiment: ${sentiment}\nSummary: ${summary || "No summary available"}\n\nCall them back ASAP before they leave a bad review.`
  try {
    await twilioClient.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: ownerPhone,
    })
  } catch (err) {
    console.error("Alert SMS failed:", err)
  }
}

async function extractAppointment(transcript: string, shopName: string, tenantId: string | null = null) {
  if (!transcript || transcript.length < 30) return null
  try {
    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 500,
      messages: [{ role: "user", content: `Read this phone call transcript from ${shopName} dog grooming salon.\n\nDid the caller request, book, or schedule a grooming appointment? Even if only partial details were given (e.g. just a date, or just a service), count it as an appointment request.\n\nIf YES, reply with JSON only (no extra text):\n{"customer_name":"...","dog_name":"...","breed":"...","service_type":"...","requested_date":"...","requested_time":"...","notes":"..."}\nUse empty string "" for any unknown fields.\n\nIf the caller only asked a question and did NOT request any appointment at all, reply: NO_APPOINTMENT\n\nTranscript:\n${transcript.slice(0, 3000)}` }]
    }, { tenantId, task: "EXTRACTION" })
    const text = (res.content[0] as any).text?.trim()
    if (!text || text.startsWith("NO_APPOINTMENT")) return null
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      try { return JSON.parse(jsonMatch[0]) } catch {}
    }
    return { notes: text.slice(0, 300) }
  } catch { return null }
}

async function extractOrder(transcript: string, restaurantName: string, tenantId: string | null = null): Promise<{ summary: string; order_type: string; delivery_address: string | null } | null> {
  if (!transcript || transcript.length < 30) return null
  try {
    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 500,
      messages: [{ role: "user", content: `Read this phone call from ${restaurantName} and extract the food order.\n\nIf food was ordered, reply with JSON only:\n{"summary":"1x Item Name ($price), 2x Item2 Name ($price) — Total: $total","order_type":"delivery|pickup|dine-in","delivery_address":"full address or null"}\n\nRules:\n- Always include the price per item in parentheses e.g. ($6.00). If the exact price was not stated, omit that item's price parentheses rather than guessing.\n- Always append " — Total: $X.XX" if a total was mentioned.\n- order_type: "delivery" if customer gave an address or asked for delivery, "pickup" if they'll collect it, "dine-in" if eating in.\n- Use digit quantities: "1x" not "One"\n\nIf NO food was ordered at all, reply: NO_ORDER\n\nTranscript:\n${transcript.slice(0, 3000)}` }]
    }, { tenantId, task: "EXTRACTION" })
    const text = (res.content[0] as any).text?.trim()
    if (!text || text.startsWith("NO_ORDER")) return null
    const match = text.match(/\{[\s\S]*\}/)
    if (match) {
      try {
        const parsed = JSON.parse(match[0])
        const rawType = (parsed.order_type || "").toLowerCase()
        const order_type = /pickup|to.go|takeout|carryout|carry.out|take.away/.test(rawType) ? "pickup"
          : /delivery|deliver/.test(rawType) ? "delivery"
          : "dine-in"
        return { summary: parsed.summary || text, order_type, delivery_address: parsed.delivery_address || null }
      } catch {}
    }
    return { summary: text, order_type: "dine-in", delivery_address: null }
  } catch { return null }
}

async function extractReservation(transcript: string, tenantId: string | null = null): Promise<{ customer_name: string; customer_phone: string; party_size: number; date: string; time: string; special_requests: string } | null> {
  if (!transcript || transcript.length < 30) return null
  try {
    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 400,
      messages: [{ role: "user", content: `Read this restaurant phone call transcript. Did the AI agent CONFIRM a table reservation? (e.g. agent said "You're all set", "I've booked that", "See you then", "Reservation confirmed" etc.)\n\nIf YES, reply with JSON only:\n{"customer_name":"...","customer_phone":"...","party_size":4,"date":"today|tomorrow|YYYY-MM-DD","time":"HH:MM","special_requests":"..."}\nUse empty string for unknown fields. party_size should be a number.\n\nIf NO confirmed reservation, reply: NO_RESERVATION\n\nTranscript:\n${transcript.slice(0, 3000)}` }]
    }, { tenantId, task: "EXTRACTION" })
    const text = (res.content[0] as any).text?.trim()
    if (!text || text.startsWith("NO_RESERVATION")) return null
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      try { return JSON.parse(jsonMatch[0]) } catch {}
    }
    return null
  } catch { return null }
}

async function extractEnquiry(transcript: string, tenantId: string | null = null): Promise<{ type: string; customer_name: string; requested_date: string; requested_time: string; address: string; guest_count: string; details: string } | null> {
  if (!transcript || transcript.length < 30) return null
  try {
    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 400,
      messages: [{ role: "user", content: `Read this restaurant phone call. Determine if the caller was making a SPECIAL ENQUIRY — specifically about banquet hall hire, catering for an event, bulk/tray orders, party planning, or pricing for large groups. Do NOT classify simple table reservations or normal food orders as enquiries.\n\nIf it IS a special enquiry, reply with JSON only (no markdown, no code blocks):\n{"type":"banquet|catering|pricing|general","customer_name":"...","requested_date":"...","requested_time":"...","address":"...","guest_count":"...","details":"brief summary of what they want"}\n\nIf it is NOT a special enquiry, reply: NOT_ENQUIRY\n\nTranscript:\n${transcript.slice(0, 3000)}` }]
    }, { tenantId, task: "EXTRACTION" })
    const text = (res.content[0] as any).text?.trim()
    if (!text || text.startsWith("NOT_ENQUIRY")) return null
    // Extract JSON even if wrapped in markdown code fences
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      try { return JSON.parse(jsonMatch[0]) } catch {}
    }
    return { type: "general", customer_name: "", requested_date: "", requested_time: "", address: "", guest_count: "", details: text.replace(/```[\w]*\n?|\n?```/g, "").trim().slice(0, 300) }
  } catch { return null }
}

async function handlePOST(req: NextRequest) {
  try {
    const raw = await req.text()
    // Retell signs every webhook. Watch mode records the result on
    // /dashboard/ops; set RETELL_WEBHOOK_ENFORCE=true to reject bad signatures.
    const signature = req.headers.get("x-retell-signature") || ""
    const apiKey = process.env.RETELL_API_KEY?.trim() || ""
    const signatureOk = !!(signature && apiKey && (await Retell.verify(raw, apiKey, signature).catch(() => false)))
    await recordEvent({ kind: "webhook_sig", name: "retell", ok: signatureOk, meta: { hasSignature: !!signature } })
    if (!signatureOk && process.env.RETELL_WEBHOOK_ENFORCE === "true") {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 })
    }
    const body = JSON.parse(raw)
    const { event, call } = body

    console.log("retell-webhook event:", event, "to:", call?.to_number, "from:", call?.from_number, "transcript_len:", call?.transcript?.length)

    if (event === "call_ended" || event === "call_analyzed" || event?.includes("call")) {
      const normalizedTo = normalizePhone(call.to_number ?? "")
      const tenant = await getTenant(call.to_number)
      const isGrooming = !!groomers[call.to_number] || !!groomers[normalizedTo] || tenant?.business_type === "grooming"
      console.log("isGrooming:", isGrooming, "to_raw:", call.to_number, "to_normalized:", normalizedTo, "tenant type:", tenant?.business_type)
      const businessType = tenant?.business_type ?? (isGrooming ? "grooming" : "restaurant")
      const tenantId = tenant?.id ?? null

      await supabase.from("calls").upsert({
        call_id: call.call_id, from_number: call.from_number, to_number: call.to_number,
        duration: call.duration_ms ? Math.round(call.duration_ms / 1000) : 0,
        transcript: call.transcript ?? "", summary: call.call_analysis?.call_summary ?? "",
        sentiment: call.call_analysis?.user_sentiment ?? "",
        status: call.call_status, business_type: businessType,
        tenant_id: tenantId,
        created_at: new Date().toISOString(),
      }, { onConflict: "call_id" })

      // Voice latency SLO: Retell reports per-stage percentiles (ms) for each call.
      const lat = (call as { latency?: Record<string, { p50?: number; p90?: number; p95?: number; p99?: number; num?: number }> }).latency
      if (lat?.e2e) {
        const n = (v?: number) => (typeof v === "number" ? Math.round(v) : null)
        await supabase.from("voice_call_metrics").upsert({
          call_id: call.call_id, tenant_id: tenantId, agent_id: (call as { agent_id?: string }).agent_id ?? null, model: "retell-llm",
          turns: lat.e2e.num ?? null, e2e_p50: n(lat.e2e.p50), e2e_p90: n(lat.e2e.p90), e2e_p95: n(lat.e2e.p95), e2e_p99: n(lat.e2e.p99),
          llm_p50: n(lat.llm?.p50), llm_p95: n(lat.llm?.p95), tts_p50: n(lat.tts?.p50), tts_p95: n(lat.tts?.p95),
          asr_p50: n(lat.asr?.p50), asr_p95: n(lat.asr?.p95), kb_p50: n(lat.knowledge_base?.p50), kb_p95: n(lat.knowledge_base?.p95), raw: lat,
        }, { onConflict: "call_id" }).then(({ error }) => { if (error) console.error("voice metrics:", error.message) })
      }

      // One alert per call, once the summary is ready.
      if (event === "call_analyzed") {
        const who = call.from_number ? `from ${call.from_number}` : ""
        const summary = (call.call_analysis?.call_summary ?? "").slice(0, 160)
        await sendToTenantOwners(tenantId, { title: `AI answered a call ${who}`.trim(), body: summary || "Open the app to see the transcript.", tag: `call-${call.call_id}` })
      }

      const sentiment = call.call_analysis?.user_sentiment ?? ""
      if (sentiment === "Negative") {
        await alertOwner(businessType, call.from_number ?? "Unknown", sentiment, call.call_analysis?.call_summary ?? "")
      }

      // Generated operating systems: the call becomes the blueprint's intake record.
      if (tenantId && event === "call_analyzed") {
        const pub = await publishedBlueprint(tenantId).catch(() => null)
        if (pub) {
          await handleOSCall(pub, tenantId, { call_id: call.call_id, from_number: call.from_number, transcript: call.transcript, summary: call.call_analysis?.call_summary })
            .catch((e) => console.error("os intake failed:", e))
          return NextResponse.json({ received: true })
        }
      }

      if (isGrooming && call.transcript) {
        const groomer = groomers[call.to_number] ?? groomers[normalizedTo]
        const groomerName = groomer?.name ?? tenant?.name ?? "Grooming Salon"
        const appt = await extractAppointment(call.transcript, groomerName, tenantId)
        if (appt) {
          const { data: existing } = await supabase.from("grooming_appointments").select("id").eq("call_id", call.call_id).limit(1)
          if (!existing || existing.length === 0) {
            await supabase.from("grooming_appointments").insert([{
              call_id: call.call_id,
              customer_phone: call.from_number || "Unknown",
              customer_name: appt.customer_name || null,
              dog_name: appt.dog_name || null,
              breed: appt.breed || null,
              service_type: appt.service_type || null,
              requested_date: appt.requested_date ? resolveDate(appt.requested_date) : null,
              requested_time: appt.requested_time || null,
              notes: appt.notes || null,
              status: "new",
              tenant_id: tenantId,
            }])
            const groomPhone = process.env.GROOMING_ALERT_PHONE
            if (groomPhone) {
              try {
                await twilioClient.messages.create({
                  body: `New grooming appointment request!\n\nDog: ${appt.dog_name || "Unknown"} (${appt.breed || "Unknown breed"})\nService: ${appt.service_type || "TBD"}\nDate: ${appt.requested_date || "TBD"} ${appt.requested_time || ""}\nOwner: ${appt.customer_name || call.from_number}\n\nCheck your dashboard to confirm.`,
                  from: process.env.TWILIO_PHONE_NUMBER!,
                  to: groomPhone,
                })
              } catch (err) { console.error("Grooming alert SMS failed:", err) }
            }

            // Check if deposit was already paid before the call ended
            if (call.from_number) {
              const cleanPhone = call.from_number.replace(/[\s\-\(\)]/g, "")
              const { data: pending } = await supabase.from("pending_deposits")
                .select("*").eq("customer_phone", cleanPhone).limit(1)
              if (pending && pending.length > 0) {
                const dep = pending[0]
                const { data: newAppt } = await supabase.from("grooming_appointments")
                  .select("id").eq("call_id", call.call_id).single()
                if (newAppt) {
                  await supabase.from("grooming_appointments").update({
                    deposit_status: "paid",
                    deposit_amount: dep.amount,
                    stripe_session_id: dep.stripe_session_id,
                  }).eq("id", newAppt.id)
                  await supabase.from("pending_deposits").delete().eq("customer_phone", cleanPhone)
                }
              }
            }
          }
        }
      }

      // Build / update customer memory profile from every call
      const isLandscaping = tenant?.business_type === "landscaping"
      if (call.transcript && call.from_number && tenantId) {
        const biz = isGrooming ? "grooming" : isLandscaping ? "landscaping" : "restaurant"
        const profile = await extractCustomerProfile(call.transcript, biz)
        if (profile) await upsertCustomerProfile(call.from_number, tenantId, biz, profile)
      }

      // Landscaping: detect quote requests and send instant SMS estimate
      if (isLandscaping && call.transcript && call.from_number && tenantId) {
        try {
          const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? ""
          await fetch(`${appUrl}/api/landscaping/quote-sms`, {
            method: "POST",
            headers: { Authorization: `Bearer ${process.env.CRON_SECRET?.replace(/\\n/g, "").trim() ?? ""}`, "Content-Type": "application/json" },
            body: JSON.stringify({
              transcript: call.transcript,
              tenant_id: tenantId,
              from_number: call.from_number,
              business_name: tenant?.name ?? "Your Landscaping Team",
            }),
          })
        } catch (err) {
          console.error("Landscaping quote-sms failed:", err)
        }
      }

      if (!isGrooming && !isLandscaping && call.transcript) {
        const restaurant = restaurants[call.to_number]
        const restaurantName = tenant?.name ?? restaurant?.name ?? "Restaurant"

        // Check for confirmed table reservation
        const reservation = await extractReservation(call.transcript, tenantId)
        if (reservation) {
          const resDate = resolveDate(reservation.date || "today")
          const resTime = reservation.time || "12:00"
          const resName = reservation.customer_name || "Phone Customer"
          const resPhone = reservation.customer_phone || call.from_number || ""
          // Dedup: same phone + date + time = same reservation regardless of name variation
          const { data: existingRes } = await supabase.from("reservations")
            .select("id").eq("tenant_id", tenantId).eq("date", resDate).eq("time", resTime).eq("customer_phone", resPhone).limit(1)
          if (!existingRes || existingRes.length === 0) {
            const partySize = reservation.party_size || 2
            // Find a free table that fits the party
            const { data: freeTables } = await supabase.from("restaurant_tables")
              .select("id,table_number,seats,section")
              .eq("tenant_id", tenantId)
              .eq("status", "available")
              .gte("seats", partySize)
              .order("seats", { ascending: true })
              .limit(1)

            const assignedTable = freeTables?.[0] ?? null
            const { data: newRes, error: resErr } = await supabase.from("reservations").insert([{
              customer_name: resName,
              customer_phone: reservation.customer_phone || call.from_number || "",
              party_size: partySize,
              date: resDate,
              time: resTime,
              special_requests: reservation.special_requests || null,
              status: "confirmed",
              table_section: assignedTable?.section ?? "Main Floor",
              table_number: assignedTable?.table_number ?? null,
              tenant_id: tenantId,
            }]).select().single()
            if (resErr) console.error("Reservation insert error:", resErr.message)

            // Mark table as reserved
            if (assignedTable && newRes) {
              await supabase.from("restaurant_tables").update({ status: "reserved" }).eq("id", assignedTable.id)
            }
          }
        }

        // Check for enquiry (banquet, catering, pricing, etc.)
        const enquiry = await extractEnquiry(call.transcript, tenantId)
        if (enquiry) {
          const { data: existingEnq } = await supabase.from("enquiries").select("id").eq("call_id", call.call_id).limit(1)
          if (!existingEnq || existingEnq.length === 0) {
            await supabase.from("enquiries").insert([{
              call_id: call.call_id,
              customer_phone: call.from_number || "Unknown",
              customer_name: enquiry.customer_name || null,
              inquiry_type: enquiry.type || "general",
              details: enquiry.details || null,
              requested_date: enquiry.requested_date || null,
              requested_time: enquiry.requested_time || null,
              address: enquiry.address || null,
              guest_count: enquiry.guest_count || null,
              status: "new",
              tenant_id: tenantId,
            }])
          }
        }

        const orderResult = await extractOrder(call.transcript, restaurantName, tenantId)
        if (orderResult) {
          const { summary: orderSummary, order_type, delivery_address } = orderResult
          const { data: existing } = await supabase.from("orders").select("id").eq("call_id", call.call_id).limit(1)
          if (!existing || existing.length === 0) {
            const { data: newOrder } = await supabase.from("orders").insert([{
              customer_phone: call.from_number || "Phone Customer",
              restaurant_phone: call.to_number || "",
              restaurant_name: restaurantName,
              call_id: call.call_id,
              items: [{ raw: call.transcript?.slice(0, 500), confirmation: orderSummary }],
              status: "new",
              order_type,
              delivery_address: delivery_address || null,
              tenant_id: tenantId,
            }]).select().single()

            const storePhone = process.env.STORE_ALERT_PHONE
            if (storePhone) {
              try {
                await twilioClient.messages.create({
                  body: `New ${order_type} order from AI call!\n\nFrom: ${call.from_number ?? "Unknown"}${delivery_address ? `\nDeliver to: ${delivery_address}` : ""}\nOrder:\n${orderSummary}\n\nCheck your dashboard for details.`,
                  from: process.env.TWILIO_PHONE_NUMBER!,
                  to: storePhone,
                })
              } catch (err) { console.error("Order alert SMS failed:", err) }
            }

            // Push to Clover POS if credentials are configured
            const cloverMerchantId = tenant?.clover_merchant_id ?? restaurant?.clover?.merchantId
            const cloverApiToken = tenant?.clover_api_token ?? restaurant?.clover?.apiToken
            const cloverSandbox = tenant?.clover_sandbox ?? restaurant?.clover?.sandbox ?? false

            if (newOrder && cloverMerchantId && cloverApiToken) {
              try {
                const itemRegex = /(\d+)x\s+([^($\n]+?)\s+\(\$(\d+(?:\.\d+)?)\)/g
                const items: { name: string; price: number; quantity: number }[] = []
                let match
                while ((match = itemRegex.exec(orderSummary)) !== null) {
                  items.push({ name: match[2].trim(), price: Math.round(parseFloat(match[3]) / parseInt(match[1]) * 100), quantity: parseInt(match[1]) })
                }
                if (items.length > 0) {
                  const result = await createCloverOrder({ merchantId: cloverMerchantId, apiToken: cloverApiToken, sandbox: cloverSandbox }, { items, customerPhone: call.from_number })
                  if (result.orderId) await supabase.from("orders").update({ status: "confirmed", clover_order_id: result.orderId }).eq("id", newOrder.id)
                }
              } catch (err) { console.error("Clover POS push failed:", err) }
            }
          }
        }
      }
    }
    return NextResponse.json({ received: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// Traced for /dashboard/ops (distributed tracing + trace coverage).
export async function POST(req: NextRequest) {
  return withSpan("retell.webhook", () => handlePOST(req))
}
