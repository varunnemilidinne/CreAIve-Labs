import { sendToTenantOwners } from "@/lib/push"
import { NextRequest, NextResponse } from "next/server"
import { withSpan } from "@/lib/ops-events"
import { createClient } from "@supabase/supabase-js"
import { isPlatformAdmin, sessionUser, tenantFor } from "@/lib/api-session"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

async function handlePOST(req: NextRequest) {
  const { tenantId, tableNumber, items, addedBy = "customer" } = await req.json()
  if (!tenantId || !tableNumber || !items?.length) {
    return NextResponse.json({ error: "tenantId, tableNumber, items required" }, { status: 400 })
  }

  // Find or create open order for this table
  let { data: order } = await supabase
    .from("table_orders")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("table_number", tableNumber)
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()

  if (!order) {
    const { data: newOrder, error } = await supabase
      .from("table_orders")
      .insert({ tenant_id: tenantId, table_number: tableNumber, status: "open" })
      .select("id")
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    order = newOrder
  }

  const rows = items.map((item: any) => ({
    order_id: order!.id,
    tenant_id: tenantId,
    table_number: tableNumber,
    item_name: item.name,
    category: item.category ?? null,
    price: item.price ?? 0,
    quantity: item.quantity ?? 1,
    notes: item.notes ?? null,
    added_by: addedBy,
  }))

  const { error } = await supabase.from("table_order_items").insert(rows)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })

  // Also insert into orders table so it shows on the restaurant dashboard
  const summary = items.map((i: any) => `${i.quantity ?? 1}x ${i.name} ($${((i.price ?? 0) * (i.quantity ?? 1)).toFixed(2)})`).join(", ")
  const total = items.reduce((s: number, i: any) => s + (i.price ?? 0) * (i.quantity ?? 1), 0)
  const confirmation = `${summary} — Total: $${total.toFixed(2)}`
  const { error: dashErr } = await supabase.from("orders").insert([{
    customer_phone: `Table ${tableNumber}`,
    restaurant_name: "",
    restaurant_phone: "",
    items: [{ raw: summary, confirmation }],
    status: "new",
    order_type: "dine-in",
    tenant_id: tenantId,
  }])
  if (dashErr) console.error("Dashboard order insert failed:", dashErr.message)
  else await sendToTenantOwners(tenantId, { title: `New order, Table ${tableNumber}`, body: `${confirmation}`.slice(0, 180), url: "/dashboard/restaurant/orders", tag: `order-${order.id}` })

  return NextResponse.json({ ok: true, orderId: order.id })
}

export async function GET(req: NextRequest) {
  const tenantId = req.nextUrl.searchParams.get("tenantId")
  const tableNumber = req.nextUrl.searchParams.get("tableNumber")
  if (!tenantId || !tableNumber) return NextResponse.json({ error: "required" }, { status: 400 })

  const { data: order } = await supabase
    .from("table_orders")
    .select("id,status,created_at")
    .eq("tenant_id", tenantId)
    .eq("table_number", tableNumber)
    .eq("status", "open")
    .order("created_at", { ascending: false })
    .limit(1)
    .single()

  if (!order) return NextResponse.json({ order: null, items: [] })

  const { data: items } = await supabase
    .from("table_order_items")
    .select("*")
    .eq("order_id", order.id)
    .order("created_at")

  return NextResponse.json({ order, items: items ?? [] })
}

// Closing or changing a table order is staff-only: guests use GET/POST from the table page.
export async function PATCH(req: NextRequest) {
  if (!sessionUser(req)) return NextResponse.json({ error: "Sign in required" }, { status: 401 })
  const { orderId, status } = await req.json()
  if (!orderId) return NextResponse.json({ error: "orderId required" }, { status: 400 })
  let q = supabase.from("table_orders").update({ status }).eq("id", orderId)
  if (!isPlatformAdmin(req)) {
    const tenant = tenantFor(req)
    if (!tenant) return NextResponse.json({ error: "Sign in required" }, { status: 401 })
    q = q.eq("tenant_id", tenant)
  }
  await q
  return NextResponse.json({ ok: true })
}

// Traced for /dashboard/ops (distributed tracing + trace coverage).
export async function POST(req: NextRequest) {
  return withSpan("order.submit", () => handlePOST(req))
}
