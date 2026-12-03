import { NextRequest, NextResponse } from "next/server"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const anthropic = intelligence("grooming.generate-caption")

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
      text: `Write an Instagram caption for this dog grooming salon post. Look at the photo and describe what you actually see — the dog, the groom, before/after, the salon, etc.

Sound like a real person who works there wrote it — casual, warm, not corporate. Like a text from a friend who loves dogs.

Rules:
- 1-3 short sentences based on what's actually in the photo.
- Conversational. Real. No buzzwords like "transformation" "pampered" "fur baby" "luxury".
- One small detail that feels specific, not generic.
- 2-3 hashtags only, lowercase, relevant. Not a wall of hashtags.
- No emojis unless one feels genuinely right (max 1).
- Do NOT start with "Look at" or "Meet" or "Introducing".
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
