import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const anthropic = intelligence("contractor.generate-caption")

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
      text: `Write an Instagram caption for this home services contractor post. Look at the photo and describe what you actually see — the job site, the work, the crew, materials, finished result, etc.

Sound like the actual contractor who did the work — straightforward, confident, not corporate.

Rules:
- 1-3 short sentences based on what's actually in the photo.
- Speak like a skilled tradesman, not a brand.
- No buzzwords: "transform" "dream home" "quality craftsmanship" "exceeding expectations".
- One real, specific detail about the work.
- 2-3 hashtags only, lowercase.
- No emojis unless one fits (max 1).
- Do NOT start with "Another satisfied customer" or "We're proud" or "Check out this".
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
