import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

function parseOrderTotal(items: any[]): number {
  if (!items?.length) return 0
  const conf = items[0]?.confirmation || items[0]?.raw || ""
  const m = conf.match(/Total:\s*\$?([\d.]+)/i)
  if (m) return parseFloat(m[1])
  let total = 0
  const re = /(\d+)x\s+[^($]+\(\$?([\d.]+)\)/g
  let match
  while ((match = re.exec(conf)) !== null) total += parseFloat(match[2])
  return total
}

// Called by Vercel cron on the 1st of each month OR manually from the dashboard
export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization")
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  // Run for all restaurant tenants
  const { data: tenants } = await supabase.from("tenants").select("id,name,phone").eq("business_type", "restaurant")
  const results: any[] = []
  for (const tenant of tenants ?? []) {
    const r = await runReport(tenant.id, tenant.name, tenant.phone)
    results.push({ tenantId: tenant.id, ...r })
  }
  return NextResponse.json({ ok: true, results })
}

// Called manually from the dashboard for a specific tenant/month
export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const { data: callerProfile } = await supabase.from("profiles").select("tenant_id").eq("id", user.id).maybeSingle()
  if (!callerProfile?.tenant_id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { tenantId, year, month } = await req.json()
  if (!tenantId) return NextResponse.json({ error: "tenantId required" }, { status: 400 })
  if (tenantId !== callerProfile.tenant_id) return NextResponse.json({ error: "Forbidden" }, { status: 403 })

  const { data: tenant } = await supabase.from("tenants").select("name,phone").eq("id", tenantId).maybeSingle()
  if (!tenant) return NextResponse.json({ error: "Tenant not found" }, { status: 404 })

  const r = await runReport(tenantId, tenant.name, tenant.phone, year, month)
  return NextResponse.json({ ok: true, ...r })
}

async function runReport(tenantId: string, tenantName: string, tenantPhone: string | null, year?: number, month?: number) {
  const now = new Date()
  const reportYear = year ?? now.getFullYear()
  const reportMonth = month ?? now.getMonth() // 0-indexed

  const monthStart = `${reportYear}-${String(reportMonth + 1).padStart(2, "0")}-01T00:00:00`
  const lastDay = new Date(reportYear, reportMonth + 1, 0).getDate()
  const monthEnd = `${reportYear}-${String(reportMonth + 1).padStart(2, "0")}-${lastDay}T23:59:59`
  const monthName = new Date(reportYear, reportMonth).toLocaleString("en-US", { month: "long", year: "numeric" })

  const { data: orders } = await supabase.from("orders")
    .select("id,customer_phone,items,created_at,order_type")
    .eq("tenant_id", tenantId).eq("status", "completed")
    .gte("created_at", monthStart).lte("created_at", monthEnd)

  const orderList = orders ?? []
  const totalRevenue = orderList.reduce((s, o) => s + parseOrderTotal(o.items), 0)
  const totalOrders = orderList.length

  // Count order types
  const types: Record<string, number> = {}
  orderList.forEach(o => { const t = o.order_type || "dine-in"; types[t] = (types[t] ?? 0) + 1 })

  // Top customers by order count
  const byPhone: Record<string, number> = {}
  orderList.forEach(o => { if (o.customer_phone && !/^Table\s/i.test(o.customer_phone)) byPhone[o.customer_phone] = (byPhone[o.customer_phone] ?? 0) + 1 })
  const topCustomers = Object.entries(byPhone).sort((a, b) => b[1] - a[1]).slice(0, 3)

  const avg = totalOrders ? (totalRevenue / totalOrders).toFixed(2) : "0.00"
  const typeStr = Object.entries(types).map(([t, c]) => `${t}: ${c}`).join(", ")
  const topStr = topCustomers.length ? topCustomers.map(([p, c]) => `${p} (${c}x)`).join(", ") : "—"

  const smsBody = [
    ` ${monthName} Report — ${tenantName}`,
    `Orders: ${totalOrders} | Revenue: $${totalRevenue.toFixed(2)}`,
    `Avg/order: $${avg}`,
    typeStr ? `Types: ${typeStr}` : "",
    topCustomers.length ? `Top customers: ${topStr}` : "",
    `Powered by Creaivelabs`,
  ].filter(Boolean).join("\n")

  // Send SMS to owner
  let smsSent = false
  if (tenantPhone && process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
    try {
      const twilio = require("twilio")
      const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN)
      await client.messages.create({ body: smsBody, from: process.env.TWILIO_PHONE_NUMBER!, to: tenantPhone })
      smsSent = true
    } catch (e: any) {
      console.error("Monthly report SMS failed:", e.message)
    }
  }

  // Cleanup: delete sales_items older than 35 days
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 35)
  await supabase.from("sales_items").delete().eq("tenant_id", tenantId).lt("sold_at", cutoff.toISOString())

  return { totalOrders, totalRevenue, smsSent, month: monthName }
}
