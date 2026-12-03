import { NextRequest, NextResponse } from "next/server"
import twilio from "twilio"
import { canSend, appendStop } from "@/lib/sms-guard"
import { requireAuth } from "@/lib/api-auth"

const client = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { customerName, customerPhone, googleLink, businessName } = await req.json()

    if (!customerPhone || !googleLink) {
      return NextResponse.json({ error: "customerPhone and googleLink are required" }, { status: 400 })
    }

    const guard = await canSend(customerPhone)
    if (!guard.ok) return NextResponse.json({ skipped: true, reason: guard.reason })

    const name = customerName ? customerName.split(" ")[0] : "there"
    const message = appendStop(`Hi ${name}! Thank you for dining at ${businessName || "our restaurant"}. We'd love to hear about your experience — could you leave us a quick Google review? It means a lot to us! ${googleLink}`)

    await client.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: customerPhone,
    })

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
