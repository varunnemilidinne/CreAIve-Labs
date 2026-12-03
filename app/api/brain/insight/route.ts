import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
export const maxDuration = 60

const anthropic = intelligence("brain.insight")

export async function POST(req: NextRequest) {
  try {
    const { summary, businessType } = pinIdentity(req, await req.json())
    if (!summary) return NextResponse.json({ error: "summary required" }, { status: 400 })

    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 400,
      messages: [{
        role: "user",
        content: `You are a sharp business advisor for a ${businessType || "small"} business. Given this daily snapshot, give ONE specific, actionable insight in 2-3 sentences. Focus on the most important thing to address today. Be direct, practical, and positive.

Business snapshot: ${summary}

Respond with just the insight — no headers, no bullets.`,
      }],
    })

    const insight = (msg.content[0] as any).text?.trim() || ""
    return NextResponse.json({ insight })
  } catch (e: any) {
    return NextResponse.json({ insight: "Unable to generate insight right now. Check your appointments and outstanding invoices manually." })
  }
}
