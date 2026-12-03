import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const anthropic = intelligence("landscaping.generate-caption")

export async function POST(req: NextRequest) {
  try {
    const { imageBase64, mediaType } = await req.json()

    const content: any[] = []

    if (imageBase64) {
      content.push({
        type: "image",
        source: { type: "base64", media_type: mediaType || "image/jpeg", data: imageBase64 },
      })
    }

    content.push({
      type: "text",
      text: `Write an Instagram caption for this landscaping or lawn care post. Look at the photo and describe what you actually see — the yard, the work done, the crew, equipment, before/after, etc.

Sound like the actual guy who does the work — down to earth, proud of the job, not a marketing agency.

Rules:
- 1-3 short sentences based on what's actually in the photo.
- Honest and direct, like a tradesman who's good at what he does.
- No fluff: "transform" "curb appeal" "dream yard" "professional results" "your vision".
- One specific detail about the work that feels real.
- 2-3 hashtags only, lowercase.
- No emojis unless one fits naturally (max 1).
- Do NOT start with "We transformed" or "Another happy customer" or "Check out".
- Just write the caption. No quotes, no explanation.`,
    })

    const res = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 300,
      messages: [{ role: "user", content }],
    })

    const caption = (res.content[0] as any).text?.trim()
    return NextResponse.json({ caption })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
