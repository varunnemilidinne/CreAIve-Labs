import { NextRequest, NextResponse } from "next/server"
import twilio from "twilio"
import { canSend, appendStop } from "@/lib/sms-guard"
import { requireAuth } from "@/lib/api-auth"

const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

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

    const name = customerName ? `Hi ${customerName}!` : "Hi there!"
    const message = appendStop(`${name} We hope your pup had a wonderful grooming session at ${businessName || "our salon"}! We'd love to hear how it went — could you spare a minute to leave us a quick review? It means the world to us!\n\n${googleLink}\n\nThank you!`)

    await twilioClient.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: customerPhone,
    })

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
