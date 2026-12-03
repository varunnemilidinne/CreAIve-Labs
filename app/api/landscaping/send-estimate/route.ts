import { pinIdentity, tenantFor, userFor } from "@/lib/api-session"
import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { Resend } from "resend"
import crypto from "crypto"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key"
)

function currency(n: number) {
  return "$" + n.toFixed(2)
}

export async function POST(req: NextRequest) {
  try {
    const {
      tenant_id, business_name, address, lat, lng,
      area_sqft, services, total, customer, notes, map_image_url,
      contractor_notes, inspection,
    } = pinIdentity(req, await req.json())

    const token = crypto.randomBytes(16).toString("hex")
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? ""
    const estimateUrl = `${appUrl}/estimate/${token}`

    // Save to DB
    const { error: dbErr } = await supabase.from("contractor_quotes").insert({
      tenant_id,
      token,
      business_name,
      customer_name: customer.name || null,
      customer_email: customer.email || null,
      customer_phone: customer.phone || null,
      address,
      lat: lat || null,
      lng: lng || null,
      area_sqft: area_sqft || null,
      services: services || [],
      total: total || 0,
      notes: notes || null,
      map_image_url: map_image_url || null,
      status: "sent",
    })
    if (dbErr) return NextResponse.json({ error: dbErr.message }, { status: 500 })

    // Send email if provided
    if (customer.email && process.env.RESEND_API_KEY) {
      const resend = new Resend(process.env.RESEND_API_KEY)
      const serviceRows = (services || []).map((s: any) => {
        const lineTotal = s.price ?? s.sqft * s.ratePerSqft
        const desc = s.description ?? `${Number(s.sqft).toLocaleString()} sq ft`
        return `<tr>
          <td style="padding:12px 0;border-bottom:1px solid #f4f4f4">
            <div style="font-size:14px;font-weight:600;color:#111">${s.service}</div>
            <div style="font-size:12px;color:#aaa;margin-top:2px">${desc}</div>
          </td>
          <td style="padding:12px 0;border-bottom:1px solid #f4f4f4;text-align:right;font-size:16px;font-weight:800;color:#111">$${Number(lineTotal).toFixed(0)}</td>
        </tr>`
      }).join("")

      await resend.emails.send({
        from: process.env.RESEND_FROM_EMAIL ?? "estimates@creaivelabs.com",
        to: customer.email,
        subject: `Your Estimate from ${business_name}`,
        html: `
<!DOCTYPE html>
<html>
<body style="font-family:-apple-system,Arial,sans-serif;background:#f0f0f0;margin:0;padding:24px 16px">
<div style="max-width:600px;margin:0 auto">

  <!-- Header -->
  <div style="background:#0a1a0a;border-radius:14px 14px 0 0;padding:28px 32px;display:flex;align-items:center;justify-content:space-between">
    <div>
      <div style="font-size:20px;font-weight:900;color:#50c8a0">${business_name}</div>
      <div style="font-size:12px;color:#3a6a3a;margin-top:3px;letter-spacing:0.5px;text-transform:uppercase">Property Inspection Estimate</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:11px;color:#4a8a4a">${new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}</div>
    </div>
  </div>

  <!-- Satellite map -->
  ${map_image_url ? `
  <div style="background:#000;overflow:hidden">
    <img src="${map_image_url}" alt="Property satellite view" style="width:100%;display:block;opacity:0.9" />
    <div style="background:linear-gradient(transparent,rgba(0,0,0,0.85));padding:28px 28px 18px;margin-top:-80px;position:relative">
      <div style="font-size:14px;font-weight:700;color:#fff"> ${address}</div>
      ${area_sqft ? `<div style="font-size:12px;color:#50c8a0;margin-top:4px"> ${Number(area_sqft).toLocaleString()} sq ft lawn measured</div>` : ""}
    </div>
  </div>` : ""}

  <!-- Body -->
  <div style="background:#fff;border-radius:0 0 14px 14px;padding:28px 32px;box-shadow:0 4px 20px rgba(0,0,0,0.08)">
    ${customer.name ? `<p style="font-size:16px;color:#111;margin:0 0 6px;font-weight:600">Hi ${customer.name},</p>` : ""}
    <p style="color:#666;font-size:14px;margin:0 0 24px;line-height:1.6">Here is your landscaping estimate for <strong>${address}</strong>. Review the services below and approve online in seconds.</p>

    ${contractor_notes ? `
    <div style="background:#f8fff8;border-left:3px solid #50c8a0;padding:14px 18px;border-radius:0 8px 8px 0;margin-bottom:24px">
      <div style="font-size:11px;font-weight:700;color:#50c8a0;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:6px">Contractor Notes</div>
      <p style="color:#444;font-size:13px;margin:0;line-height:1.6;font-style:italic">"${contractor_notes}"</p>
    </div>` : ""}

    <!-- Services -->
    <div style="font-size:11px;font-weight:700;color:#bbb;text-transform:uppercase;letter-spacing:1px;margin-bottom:12px">Services Included</div>
    <table style="width:100%;border-collapse:collapse;margin-bottom:8px">
      <tbody>${serviceRows}</tbody>
    </table>

    <!-- Total -->
    <div style="background:#0a1a0a;border-radius:10px;padding:18px 20px;display:flex;justify-content:space-between;align-items:center;margin-bottom:28px">
      <span style="font-size:14px;color:#4a8a4a;font-weight:600">Total Estimate</span>
      <span style="font-size:28px;font-weight:900;color:#50c8a0">${currency(total)}</span>
    </div>

    <a href="${estimateUrl}" style="display:block;background:#50c8a0;color:#000;text-decoration:none;padding:18px;border-radius:12px;text-align:center;font-size:16px;font-weight:800;margin-bottom:14px">
      View &amp; Approve Estimate →
    </a>
    <p style="color:#ccc;font-size:12px;text-align:center;margin:0">Tap above to review and sign digitally. Takes 30 seconds.</p>
  </div>

</div>
</body>
</html>`,
      })
    }

    return NextResponse.json({ ok: true, token, url: estimateUrl })
  } catch (err: any) {
    console.error("send-estimate error:", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
