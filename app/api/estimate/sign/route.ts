import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import twilio from "twilio"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID || "ACplaceholder000000000000000000000", process.env.TWILIO_AUTH_TOKEN || "placeholder-token")

export async function POST(req: NextRequest) {
  try {
    const { token, signature_data } = await req.json()
    if (!token || !signature_data) {
      return NextResponse.json({ error: "Missing fields" }, { status: 400 })
    }

    const { data: quote, error } = await supabase
      .from("contractor_quotes")
      .update({ status: "approved", signature_data, signed_at: new Date().toISOString() })
      .eq("token", token)
      .select("business_name, customer_name, customer_phone, address, total, tenant_id")
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })

    // Notify owner via SMS
    if (quote?.tenant_id) {
      const { data: tenant } = await supabase
        .from("tenants")
        .select("phone")
        .eq("id", quote.tenant_id)
        .single()

      if (tenant?.phone) {
        try {
          await twilioClient.messages.create({
            body: ` Estimate approved!\n\n${quote.customer_name || "A customer"} signed your estimate for ${quote.address}.\n\nTotal: $${Number(quote.total).toFixed(0)}\n\nCheck your dashboard.`,
            from: process.env.TWILIO_PHONE_NUMBER!,
            to: tenant.phone,
          })
        } catch { /* non-fatal */ }
      }
    }

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
