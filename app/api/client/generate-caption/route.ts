import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const anthropic = intelligence("client.generate-caption")

export async function POST(req: NextRequest) {
  try {
    const { businessType, businessName } = await req.json()
    const biz = businessName ?? businessType ?? "our business"

    const msg = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 200,
      messages: [{
        role: "user",
        content: `Write a short social media caption for ${biz}. Rules: 1-2 sentences, conversational tone, no corporate speak, max 2 hashtags, max 1 emoji. Sound like a real person, not a brand.`,
      }],
    })

    const caption = (msg.content[0] as any).text?.trim() ?? ""
    return NextResponse.json({ caption })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
