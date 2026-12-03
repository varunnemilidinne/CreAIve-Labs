import { NextRequest, NextResponse } from "next/server"
import twilio from "twilio"
import { requireAuth } from "@/lib/api-auth"

const client = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { phone, message } = await req.json()

    if (!phone || !message) {
      return NextResponse.json({ error: "phone and message are required" }, { status: 400 })
    }

    await client.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: phone,
    })

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
