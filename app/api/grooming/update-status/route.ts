import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { sendAutoReviewSMS } from "@/lib/send-review-sms"
import { upsertCustomerProfile } from "@/lib/customer-memory"

const SERVICE_PRICE: Record<string, number> = {
  "full groom": 85, "mini groom": 55, "luxury bath": 45,
  "nail trim": 18, "teeth brushing": 15, "de-matting": 35,
}
function estimatePrice(service: string): number {
  if (!service) return 60
  const s = service.toLowerCase()
  for (const [key, val] of Object.entries(SERVICE_PRICE)) {
    if (s.includes(key)) return val
  }
  return 60
}

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

export async function POST(req: NextRequest) {
  try {
    const token = req.headers.get("authorization")?.replace("Bearer ", "")
    if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

    const { appointmentId, status } = await req.json()
    if (!appointmentId || !status) return NextResponse.json({ error: "appointmentId and status required" }, { status: 400 })

    const { data: appt, error: fetchErr } = await supabaseAdmin
      .from("grooming_appointments").select("*").eq("id", appointmentId).single()
    if (fetchErr || !appt) return NextResponse.json({ error: "Appointment not found" }, { status: 404 })

    // DB update — MUST succeed regardless of notification errors
    const { error } = await supabaseAdmin.from("grooming_appointments").update({ status }).eq("id", appointmentId)
    if (error) throw new Error(error.message)

    // Call customer + send review request when grooming is complete
    let callResult: { placed: boolean; reason: string } | null = null
    if (status === "completed") {
      callResult = await notify(token, appt)
      console.log("call result:", callResult)

      // Write to sales_items so it appears in EOD report
      if (appt.tenant_id) {
        const price = estimatePrice(appt.service_type || "")
        ;(async () => { await supabaseAdmin.from("sales_items").insert({
          tenant_id: appt.tenant_id,
          item_name: appt.service_type || "Grooming",
          category: "Service",
          quantity: 1,
          price,
          sold_at: new Date().toISOString(),
        }) })().catch(() => {})
      }

      // Auto review SMS + customer profile update (fire-and-forget)
      if (appt.tenant_id && appt.customer_phone) {
        sendAutoReviewSMS({
          tenantId:     appt.tenant_id,
          jobId:        appt.id,
          customerPhone: appt.customer_phone,
          customerName: appt.customer_name ?? undefined,
          petName:      appt.dog_name ?? undefined,
          businessType: "grooming",
        }).catch(() => {})

        upsertCustomerProfile(appt.customer_phone, appt.tenant_id, "grooming", {
          name: appt.customer_name || "",
          pets: appt.dog_name ? [{ name: appt.dog_name, breed: appt.breed || "", notes: "" }] : [],
          preferences: "",
          last_service: appt.service_type || "Grooming",
          notes: "",
        }).catch(() => {})
      }
    }

    return NextResponse.json({ success: true, triggered: status === "completed", callPlaced: callResult?.placed ?? false, callReason: callResult?.reason ?? null })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}

async function notify(token: string, appt: any): Promise<{ placed: boolean; reason: string }> {
  const customerPhone = appt.customer_phone as string | null
  const dogName = (appt.dog_name as string) || "your pup"
  const ownerName = (appt.customer_name as string) || "there"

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
  } catch {}

  // Fallback: get tenant from the appointment's own tenant_id (works when admin views dashboard)
  if (!tenant && appt.tenant_id) {
    try {
      const { data } = await supabaseAdmin.from("tenants")
        .select("phone, name, retell_pickup_agent_id").eq("id", appt.tenant_id).single()
      tenant = data ?? null
    } catch {}
  }

  const shopName = tenant?.name || "your grooming salon"
  const cleanPhone = customerPhone?.replace(/[\s\-\(\)]/g, "") ?? ""
  const hasValidPhone = /^\+?\d{7,}$/.test(cleanPhone)
  const fromNumber = tenant?.phone
  const agentId = tenant?.retell_pickup_agent_id || process.env.RETELL_PICKUP_AGENT_ID

  console.log("notify debug:", { hasValidPhone, fromNumber, agentId: !!agentId, apiKey: !!process.env.RETELL_API_KEY, cleanPhone, tenant: !!tenant })

  if (hasValidPhone && fromNumber && agentId && process.env.RETELL_API_KEY) {
    try {
      const Retell = require("retell-sdk").default
      const retell = new Retell({ apiKey: process.env.RETELL_API_KEY })
      await retell.call.createPhoneCall({
        from_number: fromNumber,
        to_number: cleanPhone,
        override_agent_id: agentId,
        retell_llm_dynamic_variables: {
          customer_name: ownerName,
          dog_name: dogName,
          shop_name: shopName,
        },
      })
      console.log("Pickup call placed to", cleanPhone)
      return { placed: true, reason: `call placed to ${cleanPhone}` }
    } catch (err: any) {
      console.error("Pickup call failed:", err)
      return { placed: false, reason: `call failed: ${err?.message ?? String(err)}` }
    }
  } else {
    const missing: string[] = []
    if (!hasValidPhone) missing.push(`invalid phone (${cleanPhone})`)
    if (!fromNumber) missing.push("no shop phone in tenant")
    if (!agentId) missing.push("no agent ID (set RETELL_PICKUP_AGENT_ID or tenant.retell_pickup_agent_id)")
    if (!process.env.RETELL_API_KEY) missing.push("no RETELL_API_KEY")
    console.log("Pickup call skipped —", missing.join(", "))
    return { placed: false, reason: missing.join(", ") }
  }
}
