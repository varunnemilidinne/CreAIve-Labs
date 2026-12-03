import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import twilio from "twilio"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("landscaping.quote-sms")
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

const YARD_SIZES = ["small", "medium", "large"] as const
const SERVICE_MAP: Record<string, string[]> = {
  "lawn mowing":   ["mowing", "lawn mow", "cut the grass", "grass cut", "mow"],
  "tree trimming": ["tree trim", "trim tree", "prune", "bush trim", "hedge"],
  "cleanup":       ["cleanup", "clean up", "leaf", "debris", "yard clean"],
  "landscaping":   ["landscaping", "landscape design", "planting", "garden"],
  "irrigation":    ["irrigation", "sprinkler", "watering"],
  "fertilization": ["fertiliz", "fertil"],
  "mulching":      ["mulch"],
  "snow removal":  ["snow", "ice"],
}

function detectService(text: string): string {
  const lower = text.toLowerCase()
  for (const [service, keywords] of Object.entries(SERVICE_MAP)) {
    if (keywords.some(k => lower.includes(k))) return service
  }
  return "lawn mowing"
}

function detectYardSize(text: string): "small" | "medium" | "large" {
  const lower = text.toLowerCase()
  if (/\b(small|tiny|compact|small yard|small lot|quarter acre|0\.\d acre)\b/.test(lower)) return "small"
  if (/\b(large|big|huge|big yard|big lot|half acre|acre|0\.5|0\.6|0\.7|0\.8|0\.9)\b/.test(lower)) return "large"
  return "medium"
}

export async function POST(req: NextRequest) {
  const secret = (process.env.CRON_SECRET ?? "").replace(/\\n/g, "").trim()
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim()
  if (!secret || bearer !== secret) return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  try {
    const { transcript, tenant_id, from_number, business_name } = await req.json()
    if (!transcript || !tenant_id || !from_number) {
      return NextResponse.json({ error: "Missing fields" }, { status: 400 })
    }

    // 1. Ask Claude if this call has a quote request, and extract details
    const extraction = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 300,
      messages: [{
        role: "user",
        content: `Read this landscaping phone call transcript. Did the customer ask for a price quote or estimate?

If YES, reply with JSON only:
{"is_quote_request":true,"customer_name":"name or empty","service_type":"what they want","yard_size":"small|medium|large","frequency":"one-time|weekly|biweekly|monthly","notes":"anything else relevant"}

If NO quote request, reply: NO_QUOTE

Transcript:
${transcript.slice(0, 3000)}`,
      }],
    })

    const raw = (extraction.content[0] as any).text?.trim() ?? ""
    if (raw.startsWith("NO_QUOTE") || raw.includes("NO_QUOTE")) {
      return NextResponse.json({ skipped: true, reason: "no quote request" })
    }

    let extracted: any = { is_quote_request: false }
    try {
      const match = raw.match(/\{[\s\S]*\}/)
      if (match) extracted = JSON.parse(match[0])
    } catch {
      return NextResponse.json({ skipped: true, reason: "parse failed" })
    }

    if (!extracted.is_quote_request) {
      return NextResponse.json({ skipped: true, reason: "not a quote request" })
    }

    const serviceType = extracted.service_type
      ? detectService(extracted.service_type)
      : detectService(transcript)
    const yardSize = (YARD_SIZES.includes(extracted.yard_size) ? extracted.yard_size : detectYardSize(transcript)) as "small" | "medium" | "large"
    const frequency = extracted.frequency || "one-time"
    const customerName = extracted.customer_name || ""

    // 2. Look up rate card for this tenant
    const { data: rates } = await supabase
      .from("landscaping_quote_rates")
      .select("*")
      .eq("tenant_id", tenant_id)
      .eq("service_type", serviceType)
      .eq("yard_size", yardSize)
      .limit(1)

    const rate = rates?.[0]
    let priceText: string
    if (rate && (rate.price_min > 0 || rate.price_max > 0)) {
      if (rate.price_min === rate.price_max) {
        priceText = `$${rate.price_min}`
      } else {
        priceText = `$${rate.price_min}–$${rate.price_max}`
      }
    } else {
      // No rate card → give a rough generic range so the SMS still fires
      priceText = "varies based on property"
    }

    const frequencyLabel = frequency === "one-time" ? "" : `per ${frequency.replace("ly", "")} visit `

    // 3. Send SMS with instant estimate
    const greeting = customerName ? `Hi ${customerName}!` : "Hi there!"
    const smsBody = `${greeting} Thanks for calling ${business_name} 

Quick estimate for you:
${serviceType.charAt(0).toUpperCase() + serviceType.slice(1)} (${yardSize} yard) — ${priceText} ${frequencyLabel}

This is a ballpark — our team will confirm exact pricing before we start. Want to book? Call us back or reply YES and we'll reach out!

– ${business_name}`

    await twilioClient.messages.create({
      body: smsBody,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: from_number,
    })

    // 4. Log the quote to Supabase
    await supabase.from("landscaping_call_quotes").insert([{
      tenant_id,
      customer_phone: from_number,
      customer_name: customerName || null,
      service_type: serviceType,
      yard_size: yardSize,
      frequency,
      price_range: priceText,
      sms_sent: true,
      created_at: new Date().toISOString(),
    }])

    return NextResponse.json({ ok: true, price: priceText, service: serviceType, size: yardSize })
  } catch (err: any) {
    console.error("quote-sms error:", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
