import { NextRequest, NextResponse } from "next/server"
import { tenantFor } from "@/lib/api-session"
import { createClient } from "@supabase/supabase-js"
import { intelligence } from "@/lib/intelligence"
import { friendlyAIError } from "@/lib/ai-error"

export const maxDuration = 60

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const anthropic = intelligence("expenses.scan")

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ","")
    if (!token) return NextResponse.json({error:"Unauthorized"},{status:401})
    const { data: { user } } = await supabase.auth.getUser(token)
    if (!user) return NextResponse.json({error:"Unauthorized"},{status:401})

    const form = await req.formData()
    const file = form.get("file") as File | null
    const tenantId = tenantFor(req, form.get("tenantId") as string | null)
    if (!tenantId) return NextResponse.json({error:"Sign in required"},{status:401})
    const businessType = form.get("businessType") as string

    if (!file) return NextResponse.json({error:"No file provided"},{status:400})

    const bytes = await file.arrayBuffer()
    const base64 = Buffer.from(bytes).toString("base64")
    const mediaType = (file.type || "image/jpeg") as "image/jpeg" | "image/png" | "image/webp" | "image/gif"

    const aiRes = await anthropic.messages.create({
      model: "claude-opus-4-7",
      max_tokens: 2000,
      messages: [{
        role: "user",
        content: [
          {
            type: "image",
            source: { type: "base64", media_type: mediaType, data: base64 },
          },
          {
            type: "text",
            text: `Analyze this receipt/bill and extract ALL information. Return ONLY valid JSON with this exact structure:
{
  "vendor": "store or supplier name",
  "date": "YYYY-MM-DD or null if not visible",
  "total": 0.00,
  "subtotal": 0.00,
  "tax": 0.00,
  "items": [
    {
      "name": "exact product name",
      "quantity": 1,
      "unit": "each/oz/lb/case/etc",
      "unit_price": 0.00,
      "total": 0.00,
      "category": "one of: Food & Ingredients, Cleaning Supplies, Equipment, Packaging, Personal Care Products, Grooming Supplies, Office Supplies, Other"
    }
  ]
}
Extract every single line item visible. If a price is missing for an item, estimate from the total. Be precise with quantities and units.`,
          },
        ],
      }],
    })

    const text = aiRes.content[0].type === "text" ? aiRes.content[0].text : "{}"
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    let extracted: any = {}
    try { extracted = JSON.parse(jsonMatch?.[0] ?? "{}") } catch {}

    // Upload image to Supabase Storage
    let receiptUrl: string | null = null
    try {
      const ext = file.name.split(".").pop() || "jpg"
      const path = `receipts/${tenantId}/${Date.now()}.${ext}`
      const { error: upErr } = await supabase.storage.from("receipts").upload(path, bytes, { contentType: file.type, upsert: false })
      if (!upErr) {
        const { data: { publicUrl } } = supabase.storage.from("receipts").getPublicUrl(path)
        receiptUrl = publicUrl
      }
    } catch {}

    // Save to expenses table
    const { data: saved, error: saveErr } = await supabase.from("expenses").insert({
      tenant_id: tenantId,
      business_type: businessType,
      vendor_name: extracted.vendor || "Unknown",
      receipt_date: extracted.date || new Date().toISOString().split("T")[0],
      total_amount: extracted.total || 0,
      items: extracted.items || [],
      receipt_url: receiptUrl,
    }).select().single()

    if (saveErr) return NextResponse.json({ error: saveErr.message, extracted }, { status: 500 })

    return NextResponse.json({ expense: saved, extracted })
  } catch (err: any) {
    return NextResponse.json({ error: friendlyAIError(err) }, { status: 500 })
  }
}
