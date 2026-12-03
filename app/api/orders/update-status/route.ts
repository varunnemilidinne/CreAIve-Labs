import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { sendAutoReviewSMS } from "@/lib/send-review-sms"
import { upsertCustomerProfile } from "@/lib/customer-memory"

function parseItemsForSales(order: any): Array<{ item_name: string; category: string; quantity: number; price: number }> {
  const results: Array<{ item_name: string; category: string; quantity: number; price: number }> = []
  const rawItems = Array.isArray(order.items) ? order.items : []
  for (const item of rawItems) {
    const raw = item.raw || ""
    const pattern = /(\d+)x\s+([^($\n]+?)\s*\(\$?([\d.]+)\)/g
    let match
    while ((match = pattern.exec(raw)) !== null) {
      const qty = parseInt(match[1])
      const totalPrice = parseFloat(match[3])
      results.push({ item_name: match[2].trim(), category: "Food", quantity: qty, price: qty > 0 ? totalPrice / qty : 0 })
    }
  }
  if (results.length === 0 && rawItems.length > 0) {
    const conf = rawItems[0].confirmation || rawItems[0].raw || ""
    const totalMatch = conf.match(/Total:\s*\$?([\d.]+)/i)
    results.push({ item_name: "Order", category: "Food", quantity: 1, price: totalMatch ? parseFloat(totalMatch[1]) : 0 })
  }
  return results
}

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

function toE164Simple(phone: string): string {
  const d = phone.replace(/\D/g, "")
  if (d.length === 11 && d.startsWith("1")) return `+${d}`
  if (d.length === 10) return `+1${d}`
  return phone.startsWith("+") ? phone : `+${d}`
}

async function autoAwardLoyaltyPoints(
  phone: string, tenantId: string, orderId: string,
  orderTotal: number, customerName: string
) {
  if (orderTotal <= 0) return
  const pts = Math.floor(orderTotal)
  const normalizedPhone = toE164Simple(phone)
  const reason = `Order #${orderId.slice(-6)} — $${orderTotal.toFixed(2)}`

  let { data: card } = await supabaseAdmin.from("loyalty_cards")
    .select("id, total_points, lifetime_points, visit_count, customer_name")
    .eq("customer_phone", normalizedPhone).eq("tenant_id", tenantId).maybeSingle()

  if (!card) {
    // Auto-enroll on first order
    const { data: newCard } = await supabaseAdmin.from("loyalty_cards").insert({
      tenant_id: tenantId, customer_phone: normalizedPhone,
      customer_name: customerName || normalizedPhone,
      total_points: 0, lifetime_points: 0, visit_count: 0,
    }).select().single()
    card = newCard
  }
  if (!card) return

  // Guard: don't award twice for same order
  const { data: already } = await supabaseAdmin.from("loyalty_transactions")
    .select("id").eq("card_id", card.id).eq("reason", reason).maybeSingle()
  if (already) return

  await supabaseAdmin.from("loyalty_cards").update({
    total_points: (card.total_points ?? 0) + pts,
    lifetime_points: (card.lifetime_points ?? 0) + pts,
    visit_count: (card.visit_count ?? 0) + 1,
    last_visit: new Date().toISOString().split("T")[0],
    customer_name: card.customer_name || customerName || normalizedPhone,
  }).eq("id", card.id)

  await supabaseAdmin.from("loyalty_transactions").insert({
    card_id: card.id, tenant_id: tenantId, points: pts, reason,
  })
}

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { orderId, status } = await req.json()
    if (!orderId || !status) return NextResponse.json({ error: "orderId and status required" }, { status: 400 })

    const { data: order, error: fetchErr } = await supabaseAdmin
      .from("orders").select("*").eq("id", orderId).single()
    if (fetchErr || !order) return NextResponse.json({ error: "Order not found" }, { status: 404 })

    // DB update — this MUST succeed regardless of notification errors
    const { error } = await supabaseAdmin.from("orders").update({ status }).eq("id", orderId)
    if (error) throw new Error(error.message)

    // For pickup orders: call/SMS the customer when food is READY (not after they've collected it)
    if (status === "ready" && order.order_type === "pickup") {
      notify(token, order).catch(e => console.error("[notify] outer error:", e?.message))
    }

    // Notifications + review request — fire-and-forget, never block the response
    if (status === "completed") {
      // Dine-in and delivery: notify on completion. Pickup already notified at "ready".
      if (order.order_type !== "pickup") notify(token, order).catch(() => {})

      const itemSummary = Array.isArray(order.items)
        ? order.items.map((i: any) => i.confirmation || i.raw || "").filter(Boolean).join(", ")
        : ""

      // Write each item to sales_items so it appears in EOD report
      let orderTotal = 0
      if (order.tenant_id) {
        const saleRows = parseItemsForSales(order)
        if (saleRows.length > 0) {
          orderTotal = saleRows.reduce((s, r) => s + r.price * r.quantity, 0)
          ;(async () => { await supabaseAdmin.from("sales_items").insert(
            saleRows.map(r => ({ ...r, tenant_id: order.tenant_id, sold_at: new Date().toISOString() }))
          ) })().catch(() => {})
        }
      }

      // Update customer profile (skip anonymous table/walk-in orders)
      const phone = order.customer_phone as string | null
      const isRealPhone = phone && phone !== "Walk-in" && !/^Table\s/i.test(phone) && /\d{7,}/.test(phone)
      if (isRealPhone && order.tenant_id) {
        sendAutoReviewSMS({
          tenantId:      order.tenant_id,
          jobId:         order.id,
          customerPhone: phone!,
          customerName:  "there",
          businessType:  "restaurant",
        }).catch(() => {})

        upsertCustomerProfile(phone!, order.tenant_id, "restaurant", {
          name: order.customer_name || "",
          pets: [],
          preferences: "",
          last_service: itemSummary || "Order",
          notes: "",
        }).catch(() => {})

        // Auto-award 1 pt per $1 spent
        autoAwardLoyaltyPoints(
          phone!, order.tenant_id, order.id,
          orderTotal, order.customer_name || ""
        ).catch(e => console.error("[loyalty] auto-award failed:", e?.message))
      }
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

function toE164(phone: string): string {
  const digits = phone.replace(/\D/g, "")
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`
  if (digits.length === 10) return `+1${digits}`
  return phone.startsWith("+") ? phone : `+${digits}`
}

async function notify(token: string, order: any) {
  const customerPhone = order.customer_phone as string | null
  const restaurantName = (order.restaurant_name as string) || "Restaurant"
  const itemSummary = Array.isArray(order.items)
    ? order.items.map((i: any) => i.confirmation || i.raw || "").filter(Boolean).join(", ")
    : ""

  let tenant: { phone?: string; name?: string; retell_pickup_agent_id?: string } | null = null
  try {
    const { data: { user } } = await supabaseAdmin.auth.getUser(token)
    if (user) {
      const { data: profile } = await supabaseAdmin.from("profiles").select("tenant_id").eq("id", user.id).single()
      if (profile?.tenant_id) {
        const { data } = await supabaseAdmin.from("tenants")
          .select("phone, name, retell_pickup_agent_id").eq("id", profile.tenant_id).single()
        tenant = data ?? null
      }
    }
  } catch (e: any) {
    console.error("[notify] tenant lookup failed:", e?.message)
  }

  const shopName = tenant?.name || restaurantName
  const hasValidPhone = customerPhone && customerPhone !== "Walk-in" && /^\+?\d{7,}/.test(customerPhone)

  // Look up customer name
  let customerName = "there"
  if (hasValidPhone && order.tenant_id) {
    try {
      const { data: profile } = await supabaseAdmin.from("customer_profiles")
        .select("name").eq("phone", customerPhone!).eq("tenant_id", order.tenant_id).maybeSingle()
      if (profile?.name) customerName = profile.name.split(" ")[0]
    } catch {}
  }
  if (customerName === "there" && order.customer_name) {
    customerName = (order.customer_name as string).split(" ")[0]
  }

  // SMS
  if (hasValidPhone && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
    try {
      const twilio = require("twilio")
      const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
      await client.messages.create({
        body: `Hi ${customerName}! Your order${itemSummary ? ` (${itemSummary})` : ""} is ready for pickup at ${shopName}! See you soon!`,
        from: process.env.TWILIO_PHONE_NUMBER!,
        to: customerPhone!,
      })
      console.log("[notify] SMS sent to", customerPhone)
    } catch (e: any) {
      console.error("[notify] SMS failed:", e?.message)
    }
  }

  // Outbound Retell call
  // Use restaurant_phone from the order (the Retell number the customer originally called)
  // Fall back to tenant.phone from the DB if not on the order
  const rawFrom = (order.restaurant_phone as string | null) || tenant?.phone || ""
  const fromNumber = rawFrom ? toE164(rawFrom) : ""
  const agentId = tenant?.retell_pickup_agent_id || process.env.RETELL_PICKUP_AGENT_ID

  console.log("[notify] call check — hasValidPhone:", hasValidPhone, "fromNumber:", fromNumber || "(missing)", "agentId:", !!agentId, "RETELL_KEY:", !!process.env.RETELL_API_KEY, "order_type:", order.order_type)

  if (hasValidPhone && fromNumber && agentId && process.env.RETELL_API_KEY) {
    try {
      const Retell = require("retell-sdk").default
      const retell = new Retell({ apiKey: process.env.RETELL_API_KEY })
      const result = await retell.call.createPhoneCall({
        from_number: fromNumber,
        to_number: toE164(customerPhone!),
        override_agent_id: agentId,
        retell_llm_dynamic_variables: {
          customer_name: customerName,
          order_summary: itemSummary || "your order",
          restaurant_name: shopName,
        },
      })
      console.log("[notify] Retell call created:", result?.call_id)
    } catch (e: any) {
      console.error("[notify] Retell call failed:", e?.message, e?.status)
    }
  } else {
    console.warn("[notify] call skipped — missing:", {
      hasValidPhone,
      fromNumber: fromNumber || "(empty)",
      agentId: agentId || "(empty)",
      retellKey: !!process.env.RETELL_API_KEY,
    })
  }
}
