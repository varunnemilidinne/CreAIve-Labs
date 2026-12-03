import { NextRequest, NextResponse } from "next/server"
import twilio from "twilio"
import { requireAuth } from "@/lib/api-auth"

const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req)
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { phone, customerName, petName, businessName, address, businessType } = await req.json()
    if (!phone) return NextResponse.json({ error: "Phone required" }, { status: 400 })

    let message = ""

    if (businessType === "grooming") {
      message = `Hi ${customerName || "there"}! Great news — ${petName || "your pup"} is ready for pickup!\n\n${businessName || "Woof Gang"}\n${address || "2542 Quarry Lake Drive, Baltimore MD"}\n\nSee you soon!`
    } else if (businessType === "restaurant") {
      message = `Hi ${customerName || "there"}! Your order is ready for pickup!\n\n${businessName || "Restaurant"}\n${address || ""}\n\nThank you for choosing us!`
    } else {
      message = `Hi ${customerName || "there"}! Great news — your ${businessType || "service"} job is complete!\n\nThank you for choosing ${businessName || "us"}. We appreciate your business!\n\n${address || ""}`
    }

    await twilioClient.messages.create({
      body: message,
      from: process.env.TWILIO_PHONE_NUMBER!,
      to: phone,
    })

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
