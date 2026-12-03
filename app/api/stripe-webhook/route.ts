import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import Stripe from "stripe"
import { recordEvent } from "@/lib/ops-events"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"

export async function POST(req: NextRequest) {
  const body = await req.text()
  const sig = req.headers.get("stripe-signature")

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "placeholder-key")

  // Only events signed by Stripe are accepted: a browser redirect or an unsigned request never counts as a payment.
  const secret = (process.env.STRIPE_WEBHOOK_SECRET ?? "").replace(/\\n/g, "").trim()
  if (!secret) {
    await recordEvent({ kind: "webhook_sig", name: "stripe", ok: false, meta: { reason: "STRIPE_WEBHOOK_SECRET not set" } })
    return NextResponse.json({ error: "Webhook signing secret is not configured" }, { status: 503 })
  }
  let event: Stripe.Event
  try {
    if (!sig) throw new Error("missing stripe-signature header")
    event = stripe.webhooks.constructEvent(body, sig, secret)
  } catch (err: any) {
    await recordEvent({ kind: "webhook_sig", name: "stripe", ok: false, meta: { reason: String(err.message).slice(0, 200) } })
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 })
  }
  await recordEvent({ kind: "webhook_sig", name: "stripe", ok: true, meta: { type: event.type } })

  // Idempotency: Stripe retries deliveries; each event is processed once.
  const { error: dupe } = await supabase.from("stripe_events").insert([{ id: event.id, type: event.type }])
  if (dupe) {
    if (dupe.code === "23505") return NextResponse.json({ received: true, duplicate: true })
    console.error("stripe_events insert failed", dupe.message)
  }

  //  SaaS subscription signup 
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session

    if (session.mode === "subscription") {
      await handleSaaSSignup(session, stripe)
      return NextResponse.json({ received: true })
    }

    //  Landscaping invoice payment 
    if (session.mode === "payment" && session.metadata?.invoice_type === "landscaping") {
      await supabase.from("landscaping_invoices")
        .update({ status: "paid", paid_at: new Date().toISOString() })
        .eq("stripe_session_id", session.id)
      return NextResponse.json({ received: true })
    }

    //  Deposit payment (grooming) 
    const meta = session.metadata ?? {}
    const customerPhone = meta.customer_phone
    const tenantId = meta.tenant_id || null
    const dogName = meta.dog_name ?? ""
    const amountPaid = session.amount_total ? session.amount_total / 100 : 35

    if (customerPhone) {
      const { data: appts } = await supabase
        .from("grooming_appointments")
        .select("id")
        .eq("customer_phone", customerPhone)
        .not("status", "eq", "cancelled")
        .order("created_at", { ascending: false })
        .limit(1)

      if (appts && appts.length > 0) {
        await supabase.from("grooming_appointments").update({
          deposit_status: "paid",
          deposit_amount: amountPaid,
          stripe_session_id: session.id,
        }).eq("id", appts[0].id)
      } else {
        await supabase.from("pending_deposits").upsert({
          customer_phone: customerPhone,
          tenant_id: tenantId,
          amount: amountPaid,
          stripe_session_id: session.id,
          dog_name: dogName,
          created_at: new Date().toISOString(),
        }, { onConflict: "customer_phone" })
      }
    }
  }

  //  Subscription cancelled 
  if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription
    await supabase.from("tenants")
      .update({ subscription_status: "cancelled" })
      .eq("stripe_subscription_id", sub.id)
  }

  //  Payment failed 
  if (event.type === "invoice.payment_failed") {
    const invoice = event.data.object as Stripe.Invoice
    const subId = typeof (invoice as any).subscription === "string" ? (invoice as any).subscription : (invoice as any).subscription?.id
    if (subId) {
      await supabase.from("tenants")
        .update({ subscription_status: "past_due" })
        .eq("stripe_subscription_id", subId)
    }
  }

  //  Payment succeeded (recover from past_due) 
  if (event.type === "invoice.payment_succeeded") {
    const invoice = event.data.object as Stripe.Invoice
    const subId = typeof (invoice as any).subscription === "string" ? (invoice as any).subscription : (invoice as any).subscription?.id
    if (subId) {
      await supabase.from("tenants")
        .update({ subscription_status: "active" })
        .eq("stripe_subscription_id", subId)
    }
  }

  return NextResponse.json({ received: true })
}

async function handleSaaSSignup(session: Stripe.Checkout.Session, stripe: Stripe) {
  const email = session.customer_details?.email ?? session.customer_email
  if (!email) { console.error("No email on session", session.id); return }

  const stripeCustomerId = typeof session.customer === "string" ? session.customer : session.customer?.id ?? ""
  const stripeSubId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id ?? ""
  const plan = session.metadata?.plan ?? "starter"

  // Fetch trial end from subscription
  let trialEndsAt: string | null = null
  if (stripeSubId) {
    const sub = await stripe.subscriptions.retrieve(stripeSubId)
    trialEndsAt = sub.trial_end ? new Date(sub.trial_end * 1000).toISOString() : null
  }

  // Check if user already exists (e.g. existing customer upgrading)
  const { data: existingUser } = await supabase.auth.admin.listUsers()
  const existing = existingUser.users.find(u => u.email === email)

  let userId: string

  if (existing) {
    userId = existing.id
    // Update their tenant with new subscription info
    const { data: profile } = await supabase.from("profiles").select("tenant_id").eq("id", userId).single()
    if (profile?.tenant_id) {
      await supabase.from("tenants").update({
        stripe_customer_id: stripeCustomerId,
        stripe_subscription_id: stripeSubId,
        subscription_status: "trialing",
        subscription_plan: plan,
        trial_ends_at: trialEndsAt,
      }).eq("id", profile.tenant_id)
    }
    return
  }

  // Create new tenant
  const { data: tenant, error: tenantErr } = await supabase.from("tenants").insert({
    name: "My Restaurant",
    business_type: "restaurant",
    stripe_customer_id: stripeCustomerId,
    stripe_subscription_id: stripeSubId,
    subscription_status: "trialing",
    subscription_plan: plan,
    trial_ends_at: trialEndsAt,
    onboarding_complete: false,
  }).select("id").single()

  if (tenantErr || !tenant) {
    console.error("Failed to create tenant:", tenantErr)
    return
  }

  // Invite user — Supabase sends the welcome email automatically
  const { data: inviteData, error: inviteErr } = await supabase.auth.admin.inviteUserByEmail(email, {
    redirectTo: `${APP_URL}/onboarding`,
    data: { tenant_id: tenant.id, role: "restaurant" },
  })

  if (inviteErr || !inviteData.user) {
    console.error("Failed to invite user:", inviteErr)
    return
  }

  userId = inviteData.user.id

  // Create profile row
  await supabase.from("profiles").insert({
    id: userId,
    tenant_id: tenant.id,
    role: "restaurant",
  })

  console.log("New restaurant signup provisioned:", email, tenant.id)
}
