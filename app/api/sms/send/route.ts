import { NextRequest, NextResponse } from "next/server"
import twilio from "twilio"
import { requireAuth } from "@/lib/api-auth"

const client = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { to, body } = await req.json()
    if (!to || !body) return NextResponse.json({ error: "to and body are required" }, { status: 400 })

    const msg = await client.messages.create({
      body,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to,
    })

    return NextResponse.json({ ok: true, sid: msg.sid })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
