import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import Stripe from "stripe"
import twilio from "twilio"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

// Called by Retell agent tool during live call
export async function POST(req: NextRequest) {
  try {
    // Retell signs requests with a secret — check it if configured
    const secret = req.headers.get("x-retell-secret")
    if (process.env.RETELL_TOOL_SECRET && secret !== process.env.RETELL_TOOL_SECRET) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const customerPhone: string = body.customer_phone ?? body.from_number ?? ""
    const dogName: string = body.dog_name ?? "your pup"
    const ownerName: string = body.customer_name ?? "there"
    const toNumber: string = body.to_number ?? ""

    if (!customerPhone) {
      return NextResponse.json({ success: false, message: "No customer phone provided" })
    }

    // Get tenant from the shop's phone number (to_number = shop number)
    let shopName = "your grooming salon"
    let tenantId: string | null = null
    if (toNumber) {
      const { data: tenant } = await supabase.from("tenants").select("id, name").eq("phone", toNumber).single()
      if (tenant) { shopName = tenant.name ?? shopName; tenantId = tenant.id }
    }

    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "placeholder-key")

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items: [{
        price_data: {
          currency: "usd",
          product_data: {
            name: `${shopName} — Grooming Deposit`,
            description: `$35 deposit to secure ${dogName}'s grooming appointment. Your spot is held once payment is complete.`,
          },
          unit_amount: 3500,
        },
        quantity: 1,
      }],
      mode: "payment",
      success_url: "https://app.creaivelabs.com/deposit-success",
      cancel_url: "https://app.creaivelabs.com/deposit-cancel",
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      metadata: {
        customer_phone: customerPhone,
        dog_name: dogName,
        owner_name: ownerName,
        tenant_id: tenantId ?? "",
        shop_name: shopName,
      },
    })

    // SMS the link to the customer
    const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")
    const cleanPhone = customerPhone.replace(/[\s\-\(\)]/g, "")
    try {
      await twilioClient.messages.create({
        body: `${shopName} here!\n\nHi ${ownerName}, thanks for calling us. Here's your secure $35 deposit link to hold ${dogName}'s grooming appointment:\n\n${session.url}\n\nPowered by Stripe — 100% secure. Link expires in 1 hour.\n\n– ${shopName} Team`,
        from: process.env.TWILIO_PHONE_NUMBER!,
        to: cleanPhone,
      })
    } catch (smsErr) {
      console.error("SMS failed:", smsErr)
    }

    console.log("Deposit link sent to", cleanPhone, session.url)
    return NextResponse.json({ success: true, message: `Payment link sent to ${customerPhone}` })
  } catch (err: any) {
    console.error("deposit-link error:", err)
    return NextResponse.json({ success: false, message: err.message }, { status: 500 })
  }
}
