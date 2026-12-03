import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const anthropic = intelligence("ai.review-reply")

export async function POST(req: NextRequest) {
  try {
    const { review, businessName, businessType } = await req.json()
    if (!review?.trim()) return NextResponse.json({ error: "Review text required" }, { status: 400 })

    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 220,
      messages: [{
        role: "user",
        content: `Write a professional owner reply to this Google review for "${businessName || "our business"}" (${businessType || "local business"}).

Rules: Under 80 words. Sound human and warm, not corporate. If negative, acknowledge and invite them back to make it right. If positive, thank them genuinely and personally. Never use phrases like "We strive to" or "We apologize for any inconvenience".

Review: "${review}"

Return only the reply text, no quotes, no prefix.`,
      }],
    })

    const reply = (msg.content[0] as any).text.trim()
    return NextResponse.json({ reply })
  } catch (e: any) {
    return NextResponse.json({ error: friendlyAIError(e) }, { status: 500 })
  }
}
