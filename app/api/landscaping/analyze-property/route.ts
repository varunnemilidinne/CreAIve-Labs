import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import type Anthropic from "@anthropic-ai/sdk"
import { intelligence } from "@/lib/intelligence"
export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("landscaping.analyze-property")

export async function POST(req: NextRequest) {
  try {
    const { images, notes, address, tenant_id } = pinIdentity(req, await req.json())
    // images: array of base64 strings (jpeg/png)

    if (!images || images.length === 0) {
      return NextResponse.json({ error: "No images provided" }, { status: 400 })
    }

    // Load this tenant's rate card so Claude can use real prices
    let rateContext = ""
    if (tenant_id) {
      const { data: rates } = await supabase
        .from("landscaping_quote_rates")
        .select("service_type, yard_size, price_min, price_max")
        .eq("tenant_id", tenant_id)
      if (rates && rates.length > 0) {
        rateContext = "\n\nOWNER'S RATE CARD (use these prices):\n" +
          rates.map(r => `- ${r.service_type} (${r.yard_size} yard): $${r.price_min}–$${r.price_max}`).join("\n")
      }
    }

    // Build the message content — all photos + text prompt
    const imageContent: Anthropic.ImageBlockParam[] = images.map((b64: string) => ({
      type: "image" as const,
      source: {
        type: "base64" as const,
        media_type: "image/jpeg" as const,
        data: b64.replace(/^data:image\/\w+;base64,/, ""),
      },
    }))

    const textPrompt = `You are an expert property inspector and contractor estimator. Analyze ALL photos carefully.
${address ? `Property address: ${address}` : ""}
${notes ? `Contractor notes: ${notes}` : ""}
${rateContext}

IMPORTANT — some photos may be THERMAL IMAGES (infrared/heat map images with orange, yellow, blue, purple color gradients and temperature readings like MAX/MIN values). If you see any thermal images:
- Identify hot spots (white/yellow/orange = warm/hot areas)
- Identify cold/moisture spots (blue/purple = cool areas, often indicating moisture, water infiltration, or heat loss)
- Note exact locations of anomalies (e.g. "upper left corner", "around skylight frame", "along the ridge")
- Describe what the thermal pattern suggests (active leak, moisture buildup, heat loss, etc.)

For ALL photos (thermal and regular) identify:
1. All work visibly needed (mowing, trimming, cleanup, roof repair, moisture damage, etc.)
2. Property/yard size estimate
3. Condition severity (good/fair/poor)
4. Specific problem areas with locations

Reply with JSON only — no markdown, no explanation:
{
  "yard_size": "small|medium|large",
  "condition": "good|fair|poor",
  "condition_note": "one sentence describing the overall condition",
  "has_thermal": true or false,
  "thermal_findings": "detailed description of what thermal images show — moisture locations, temperature anomalies, heat loss areas. Empty string if no thermal images.",
  "thermal_severity": "none|minor|moderate|severe",
  "services": [
    {
      "name": "service name",
      "description": "specific detail with location e.g. moisture damage around skylight — thermal confirmed active infiltration",
      "unit": "per visit|one-time|per sq ft",
      "qty": 1,
      "unit_price": 75,
      "notes": "any special difficulty or urgency note"
    }
  ],
  "total_estimate": 150,
  "ai_summary": "2-3 sentence professional summary the contractor can share with the customer. If thermal images present, mention thermal evidence specifically.",
  "followup_needed": "anything the AI recommends the contractor verify in person"
}`

    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      messages: [{
        role: "user",
        content: [
          ...imageContent,
          { type: "text", text: textPrompt },
        ],
      }],
    })

    const raw = (response.content[0] as any).text?.trim() ?? ""
    const jsonMatch = raw.match(/\{[\s\S]*\}/)
    if (!jsonMatch) {
      return NextResponse.json({ error: "Could not parse AI response" }, { status: 500 })
    }

    const result = JSON.parse(jsonMatch[0])
    return NextResponse.json({ ok: true, analysis: result })
  } catch (err: any) {
    console.error("analyze-property error:", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
