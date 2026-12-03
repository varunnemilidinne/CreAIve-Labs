import { NextRequest, NextResponse } from "next/server"
import Stripe from "stripe"

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "placeholder-key")

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"

const PRICE_IDS: Record<string, string> = {
  starter: process.env.STRIPE_PRICE_STARTER ?? "",
  growth:  process.env.STRIPE_PRICE_GROWTH  ?? "",
}

export async function POST(req: NextRequest) {
  try {
    const { plan, email } = await req.json()
    const priceId = PRICE_IDS[plan as string]

    if (!priceId) {
      return NextResponse.json({ error: "Invalid plan or price not configured" }, { status: 400 })
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      customer_email: email ?? undefined,
      allow_promotion_codes: true,
      subscription_data: {
        trial_period_days: 14,
        metadata: { plan },
      },
      success_url: `${APP_URL}/signup/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url:  `${APP_URL}/#pricing`,
    })

    return NextResponse.json({ url: session.url })
  } catch (err: any) {
    console.error("Stripe checkout error:", err.message)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
