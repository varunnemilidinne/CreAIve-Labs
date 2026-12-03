import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import twilio from "twilio"
import { canSend, appendStop } from "@/lib/sms-guard"
import { friendlyAIError } from "@/lib/ai-error"
import { requireAuth } from "@/lib/api-auth"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("brain.proactive-outreach")
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

// Called daily by cron — finds customers whose predicted_next_visit is in 3-5 days
// and sends a personalized "you're due" SMS
export async function POST(req: NextRequest) {
  try {
    const { tenantId, businessType = "grooming", secretKey, dryRun = false } = await req.json()

    if (secretKey !== process.env.CRON_SECRET && !tenantId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (tenantId && secretKey !== process.env.CRON_SECRET) {
      const auth = await requireAuth(req)
      if (!auth?.tenantId || auth.tenantId !== tenantId) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 })
      }
    }

    const today = new Date()
    const in3Days = new Date(today.getTime() + 3 * 86400000).toISOString().split("T")[0]
    const in5Days = new Date(today.getTime() + 5 * 86400000).toISOString().split("T")[0]

    // Find customers whose predicted next visit is in 3-5 days
    let query = supabase.from("customer_profiles")
      .select("*, tenants!inner(name, phone)")
      .eq("business_type", businessType)
      .gte("predicted_next_visit", in3Days)
      .lte("predicted_next_visit", in5Days)
      .not("phone", "is", null)

    if (tenantId) query = query.eq("tenant_id", tenantId)

    const { data: due } = await query.limit(100)
    if (!due || due.length === 0) {
      return NextResponse.json({ sent: 0, message: "No customers due in next 3-5 days" })
    }

    // Filter out customers who were already contacted in the last 14 days
    const twoWeeksAgo = new Date(today.getTime() - 14 * 86400000).toISOString().split("T")[0]
    const eligible = due.filter((c: any) => {
      const notes = c.notes ?? ""
      const lastOutreachMatch = notes.match(/Proactive SMS sent (\d{4}-\d{2}-\d{2})/)
      if (!lastOutreachMatch) return true
      return lastOutreachMatch[1] < twoWeeksAgo
    })

    if (eligible.length === 0) {
      return NextResponse.json({ sent: 0, message: "All due customers were recently contacted" })
    }

    const results: { name: string; phone: string; message: string; sent: boolean }[] = []

    for (const customer of eligible) {
      const petName = customer.pets?.[0]?.name ?? null
      const breed = customer.pets?.[0]?.breed ?? null
      const shopName = (customer as any).tenants?.name ?? "us"
      const daysUntil = Math.round((new Date(customer.predicted_next_visit).getTime() - today.getTime()) / 86400000)
      const visitCount = customer.visit_count ?? 1

      // Claude writes the message
      const prompt = `Write a SHORT, warm, personalized SMS for a ${businessType} business called "${shopName}".

Customer:
- Name: ${customer.name || "there"}
- ${petName ? `Pet: ${petName}${breed ? ` (${breed})` : ""}` : ""}
- Based on their booking pattern, they're likely due for their next ${businessType === "grooming" ? "groom" : "service"} in ${daysUntil} days
- They've visited ${visitCount} time${visitCount !== 1 ? "s" : ""} before
- Last service: ${customer.last_service || "not specified"}
- Average interval: every ${customer.avg_interval_days ?? 42} days

Rules:
- Max 160 characters
- Sound like a real person texting, not marketing
- Reference ${petName ? `${petName} by name` : "them by name"}
- Mention their typical schedule naturally ("you usually come around this time")
- Offer to hold their usual slot
- End with the business name
- NEVER say "AI" or "predicted" or "algorithm"

Return the SMS text only.`

      const res = await anthropic.messages.create({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 200,
        messages: [{ role: "user", content: prompt }],
      })
      const smsText = (res.content[0] as any).text?.trim()

      let sent = false
      const guard = customer.phone ? await canSend(customer.phone) : { ok: false }
      if (!dryRun && customer.phone && guard.ok && process.env.TWILIO_PHONE_NUMBER) {
        try {
          const fromPhone = (customer as any).tenants?.phone ?? process.env.TWILIO_PHONE_NUMBER
          await twilioClient.messages.create({
            body: appendStop(smsText),
            from: fromPhone,
            to: customer.phone,
          })
          sent = true

          // Mark as contacted
          await supabase.from("customer_profiles").update({
            notes: [(customer.notes ?? ""), `Proactive SMS sent ${today.toISOString().split("T")[0]}`].filter(Boolean).join(" | ")
          }).eq("id", customer.id)
        } catch (e) {
          console.error("SMS failed:", e)
        }
      }

      results.push({ name: customer.name ?? "Unknown", phone: customer.phone, message: smsText, sent })
    }

    return NextResponse.json({
      sent: results.filter(r => r.sent).length,
      dryRun,
      results,
    })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
