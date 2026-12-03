import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
export const maxDuration = 60

const anthropic = intelligence("ai.call-insight")

export async function POST(req: NextRequest) {
  try {
    const { transcript, summary } = await req.json()
    const text = (transcript || summary || "").trim()
    if (!text) return NextResponse.json({ sentiment: "neutral", insight: "No content to analyze" })

    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 120,
      messages: [{
        role: "user",
        content: `Analyze this call and return JSON only with no markdown:
{"sentiment":"happy"|"neutral"|"frustrated","insight":"one sentence: what did the caller want and what was the outcome"}

Call content: ${text.slice(0, 2000)}`,
      }],
    })

    const raw = (msg.content[0] as any).text.trim()
      .replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim()
    const parsed = JSON.parse(raw)
    return NextResponse.json(parsed)
  } catch {
    return NextResponse.json({ sentiment: "neutral", insight: "Could not analyze call" })
  }
}
