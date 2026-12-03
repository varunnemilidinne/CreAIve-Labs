import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import Stripe from "stripe"
import twilio from "twilio"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"

// GET /api/landscaping/invoice?user_id=xxx
export async function GET(req: NextRequest) {
  const userId = userFor(req, req.nextUrl.searchParams.get("user_id"))
  if (!userId) return NextResponse.json({ error: "Missing user_id" }, { status: 400 })

  const { data, error } = await supabase
    .from("landscaping_invoices")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ invoices: data ?? [] })
}

// POST /api/landscaping/invoice — create invoice (optionally generate Stripe link)
export async function POST(req: NextRequest) {
  try {
    const body = pinIdentity(req, await req.json())
    const {
      user_id, tenant_id, job_id, client_name, client_email, client_phone,
      address, line_items, tax_rate, notes, due_date, send_now,
    } = body

    if (!user_id || !client_name || !line_items) {
      return NextResponse.json({ error: "user_id, client_name, line_items required" }, { status: 400 })
    }

    const subtotal = (line_items as { description: string; qty: number; unit_price: number }[])
      .reduce((s, i) => s + i.qty * i.unit_price, 0)
    const taxAmt = subtotal * ((tax_rate ?? 0) / 100)
    const total = subtotal + taxAmt

    let stripe_payment_link: string | null = null
    let stripe_session_id: string | null = null

    if (send_now && client_email && process.env.STRIPE_SECRET_KEY) {
      const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        payment_method_types: ["card"],
        customer_email: client_email,
        line_items: (line_items as { description: string; qty: number; unit_price: number }[]).map(li => ({
          price_data: {
            currency: "usd",
            product_data: { name: li.description },
            unit_amount: Math.round(li.unit_price * 100),
          },
          quantity: li.qty,
        })),
        metadata: { invoice_type: "landscaping", user_id, tenant_id: tenant_id ?? "" },
        success_url: `${APP_URL}/invoice-paid?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${APP_URL}/dashboard/landscaping/invoices`,
      })
      stripe_payment_link = session.url
      stripe_session_id = session.id
    }

    const { data, error } = await supabase.from("landscaping_invoices").insert({
      user_id,
      tenant_id: tenant_id ?? null,
      job_id: job_id ?? null,
      client_name,
      client_email: client_email ?? null,
      client_phone: client_phone ?? null,
      address: address ?? null,
      line_items,
      subtotal,
      tax_rate: tax_rate ?? 0,
      total,
      notes: notes ?? null,
      due_date: due_date ?? null,
      status: send_now ? "sent" : "draft",
      stripe_payment_link,
      stripe_session_id,
      created_at: new Date().toISOString(),
    }).select().single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Send SMS with payment link if phone provided
    if (send_now && client_phone && stripe_payment_link && process.env.TWILIO_ACCOUNT_SID) {
      const tw = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
      const msg = `Hi ${client_name}, your invoice of $${total.toFixed(2)} is ready. Pay securely here: ${stripe_payment_link}`
      await tw.messages.create({ body: msg, from: process.env.TWILIO_PHONE_NUMBER!, to: client_phone }).catch(() => {})
    }

    return NextResponse.json({ ok: true, invoice: data })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// PATCH /api/landscaping/invoice — update status
export async function PATCH(req: NextRequest) {
  try {
    const { id, status, stripe_payment_link, paid_at } = pinIdentity(req, await req.json())
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 })

    const updates: any = {}
    if (status) updates.status = status
    if (stripe_payment_link) updates.stripe_payment_link = stripe_payment_link
    if (paid_at || status === "paid") updates.paid_at = paid_at ?? new Date().toISOString()

    const { data, error } = await supabase
      .from("landscaping_invoices")
      .update(updates)
      .eq("id", id)
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true, invoice: data })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

// DELETE /api/landscaping/invoice
export async function DELETE(req: NextRequest) {
  const { id } = pinIdentity(req, await req.json())
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 })
  const { error } = await supabase.from("landscaping_invoices").delete().eq("id", id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
