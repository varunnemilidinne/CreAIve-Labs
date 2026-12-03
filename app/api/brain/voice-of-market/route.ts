import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import { requireAuth } from "@/lib/api-auth"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("brain.voice-of-market")

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!auth || !auth.tenantId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { businessType } = await req.json()

    const thirtyAgo = new Date(); thirtyAgo.setDate(thirtyAgo.getDate() - 30)

    let query = supabase.from("calls")
      .select("transcript, summary, business_type, tenant_id, from_number")
      .eq("tenant_id", auth.tenantId)
      .gte("created_at", thirtyAgo.toISOString())
      .not("transcript", "is", null)
      .limit(200)

    if (businessType) query = query.eq("business_type", businessType)

    const { data: calls } = await query

    if (!calls || calls.length < 5) {
      return NextResponse.json({
        insights: [],
        totalCalls: calls?.length ?? 0,
        message: "Need at least 5 calls to generate insights. Keep collecting data!"
      })
    }

    // Sample transcripts (keep costs low)
    const sample = calls.slice(0, 50)
    const transcriptBlock = sample.map((c: any, i: number) =>
      `[Call ${i + 1}]: ${(c.summary || c.transcript || "").slice(0, 200)}`
    ).join("\n")

    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 2500,
      messages: [{
        role: "user",
        content: `You are analyzing ${calls.length} real customer phone calls from ${businessType || "multiple"} businesses.

Transcripts sample:
${transcriptBlock}

Find the most valuable patterns. Return JSON only:
{
  "insights": [
    {
      "type": "opportunity|gap|trend|warning",
      "title": "short punchy title",
      "description": "what you found",
      "frequency": "X% of calls",
      "value": "estimated revenue or impact",
      "action": "what the business should do about it"
    }
  ],
  "topRequests": ["most common thing customers asked for 1", "2", "3"],
  "complaints": ["most common complaint 1", "2"],
  "summary": "one sentence overview of what the data shows"
}

Return 4-6 insights. Be specific and actionable. Base everything strictly on what's in the transcripts.`
      }]
    })

    const text = (res.content[0] as any).text?.trim()
    const match = text.match(/\{[\s\S]*\}/)
    let result = { insights: [], topRequests: [], complaints: [], summary: "" }
    if (match) {
      try { result = JSON.parse(match[0]) } catch { /* malformed AI response — use empty fallback */ }
    }

    return NextResponse.json({ ...result, totalCalls: calls.length })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
