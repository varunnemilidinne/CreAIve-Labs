import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { sendAutoReviewSMS } from "@/lib/send-review-sms"
import { upsertCustomerProfile } from "@/lib/customer-memory"

const SERVICE_PRICE: Record<string, number> = {
  "swedish massage": 90, "deep tissue": 110, "hot stone": 130,
  "facial": 85, "manicure": 45, "pedicure": 55,
  "body scrub": 95, "waxing": 40,
}

function estimatePrice(service: string): number {
  if (!service) return 80
  const s = service.toLowerCase()
  for (const [key, val] of Object.entries(SERVICE_PRICE)) {
    if (s.includes(key)) return val
  }
  return 80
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

    const { appointmentId, status } = pinIdentity(req, await req.json())
    if (!appointmentId || !status) return NextResponse.json({ error: "appointmentId and status required" }, { status: 400 })

    const { data: appt, error: fetchErr } = await supabaseAdmin
      .from("spa_appointments").select("*").eq("id", appointmentId).single()
    if (fetchErr || !appt) return NextResponse.json({ error: "Appointment not found" }, { status: 404 })

    const { error } = await supabaseAdmin.from("spa_appointments").update({ status }).eq("id", appointmentId)
    if (error) throw new Error(error.message)

    if (status === "completed" && appt.tenant_id) {
      const price = estimatePrice(appt.service_type || "")
      ;(async () => { await supabaseAdmin.from("sales_items").insert({
        tenant_id: appt.tenant_id,
        item_name: appt.service_type || "Spa Service",
        category: "Service",
        quantity: 1,
        price,
        sold_at: new Date().toISOString(),
      }) })().catch(() => {})

      if (appt.customer_phone) {
        sendAutoReviewSMS({
          tenantId: appt.tenant_id,
          jobId: appt.id,
          customerPhone: appt.customer_phone,
          customerName: appt.customer_name ?? undefined,
          businessType: "spa",
        }).catch(() => {})

        upsertCustomerProfile(appt.customer_phone, appt.tenant_id, "spa", {
          name: appt.customer_name || "",
          preferences: appt.notes || "",
          last_service: appt.service_type || "Spa Service",
          notes: "",
        }).catch(() => {})
      }
    }

    return NextResponse.json({ success: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
