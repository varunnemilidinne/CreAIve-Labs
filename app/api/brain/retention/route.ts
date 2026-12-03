import { NextRequest, NextResponse } from "next/server"
import { tenantFor } from "@/lib/api-session"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import twilio from "twilio"
import { canSend, appendStop } from "@/lib/sms-guard"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("brain.retention")
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

// GET — fetch at-risk customers
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  // Customer lists are private: always the signed-in business (platform admins may pick one)
  const tenantId = tenantFor(req, searchParams.get("tenantId"))
  const businessType = searchParams.get("businessType") ?? "grooming"
  if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 })

  const now = new Date()
  const d30 = new Date(now); d30.setDate(now.getDate() - 30)
  const d45 = new Date(now); d45.setDate(now.getDate() - 45)
  const d60 = new Date(now); d60.setDate(now.getDate() - 60)

  const { data } = await supabase.from("customer_profiles")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("business_type", businessType)
    .lt("last_call_date", d30.toISOString().split("T")[0])
    .order("last_call_date", { ascending: true })
    .limit(100)

  const customers = (data ?? []).map((c: any) => {
    const lastDate = new Date(c.last_call_date)
    const daysAgo = Math.floor((now.getTime() - lastDate.getTime()) / (1000 * 60 * 60 * 24))
    const risk = daysAgo >= 60 ? "critical" : daysAgo >= 45 ? "high" : "warning"
    return { ...c, daysAgo, risk }
  })

  return NextResponse.json({ customers })
}

// POST — send personalized SMS to a customer
export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { data: { user } } = await supabase.auth.getUser(token)
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    const { data: callerProfile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).maybeSingle()
    if (!callerProfile?.tenant_id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { customerId, tenantId, businessType, shopName } = await req.json()

    // Ensure the caller can only send SMS for their own tenant
    if (tenantId !== callerProfile.tenant_id) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

    const { data: customer } = await supabase.from("customer_profiles")
      .select("*").eq("id", customerId).single()
    if (!customer) return NextResponse.json({ error: "Customer not found" }, { status: 404 })

    const { data: tenant } = await supabase.from("tenants").select("name, phone").eq("id", tenantId).single()
    const biz = tenant?.name ?? shopName ?? "us"

    // Build customer context for Claude
    const pets = (customer.pets ?? []).filter((p: any) => p.name).map((p: any) => p.name).join(", ")
    const profile = `
Name: ${customer.name || "Customer"}
Last service: ${customer.last_service || "grooming"}
Days since last visit: ${Math.floor((Date.now() - new Date(customer.last_call_date).getTime()) / (1000 * 60 * 60 * 24))}
Visit count: ${customer.visit_count ?? 1}
Pets: ${pets || "unknown"}
Notes: ${customer.notes || "none"}
Preferences: ${customer.preferences || "none"}
`.trim()

    // Claude determines message type and writes it
    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 200,
      messages: [{
        role: "user",
        content: `Write a SHORT, warm, personalized re-engagement SMS for a ${businessType} business called "${biz}".

Customer profile:
${profile}

Rules:
- Max 160 characters
- Sound like a real person texting, not marketing
- If they're loyal (3+ visits), use exclusivity tone: "we saved a spot for you"
- If they're price-conscious (mentioned in notes), offer a small perk or discount
- If they're a new customer (1-2 visits), use friendly/welcoming tone
- Reference their pet by name if grooming
- Never sound robotic or spammy
- End with the business name

Return the SMS text only, nothing else.`
      }]
    })

    const smsText = (res.content[0] as any).text?.trim()

    // Send via Twilio
    let sent = false
    const phone = customer.phone
    const guard = phone ? await canSend(phone) : { ok: false }
    if (phone && guard.ok && process.env.TWILIO_PHONE_NUMBER) {
      try {
        await twilioClient.messages.create({
          body: appendStop(smsText),
          from: tenant?.phone ?? process.env.TWILIO_PHONE_NUMBER!,
          to: phone,
        })
        sent = true

        // Update last_call_date to avoid re-targeting same customer
        await supabase.from("customer_profiles").update({
          notes: [(customer.notes ?? ""), `Re-engagement SMS sent ${new Date().toISOString().split("T")[0]}`].filter(Boolean).join(" | ")
        }).eq("id", customerId)
      } catch (err) { console.error("SMS failed:", err) }
    }

    return NextResponse.json({ sent, preview: smsText })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
