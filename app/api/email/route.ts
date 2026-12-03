import { NextRequest, NextResponse } from "next/server"
import { Resend } from "resend"

const FROM    = process.env.RESEND_FROM_EMAIL ?? "hello@creaivelabs.com"
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com"

//  Shared layout wrapper 
function layout(content: string, previewText = "") {
  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
${previewText ? `<div style="display:none;max-height:0;overflow:hidden">${previewText}</div>` : ""}
</head>
<body style="margin:0;padding:0;background:#030303;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#030303;padding:40px 20px">
    <tr><td align="center">
      <table width="560" cellpadding="0" cellspacing="0" style="background:#0d0d0d;border:1px solid #1a1a1a;border-radius:12px;overflow:hidden">
        <!-- Logo header -->
        <tr>
          <td style="padding:20px 32px;border-bottom:1px solid #1a1a1a;display:flex;align-items:center;gap:12px">
            <span style="display:inline-block;width:32px;height:32px;background:linear-gradient(135deg,#e05555,#c0392b);border-radius:8px;font-size:16px;font-weight:900;color:#fff;text-align:center;line-height:32px">C</span>
            <span style="font-size:13px;font-weight:700;color:#555;margin-left:10px">creAIve Labs</span>
          </td>
        </tr>
        <!-- Content -->
        ${content}
        <!-- Footer -->
        <tr>
          <td style="border-top:1px solid #1a1a1a;padding:20px 32px;text-align:center">
            <p style="margin:0;color:#333;font-size:11px">
              creAIve Labs &middot; <a href="${APP_URL}" style="color:#555;text-decoration:none">app.creaivelabs.com</a>
              &middot; <a href="mailto:hello@creaivelabs.com" style="color:#555;text-decoration:none">hello@creaivelabs.com</a>
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
}

function btn(label: string, href: string) {
  return `<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:8px 0">
    <a href="${href}" style="display:inline-block;background:linear-gradient(135deg,#e05555,#c0392b);color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:13px 28px;border-radius:8px">${label}</a>
  </td></tr></table>`
}

function check(text: string) {
  return `<div style="display:flex;align-items:flex-start;gap:10px;margin-bottom:8px">
    <span style="color:#50c8a0;font-size:14px;margin-top:1px">&#10003;</span>
    <span style="color:#aaa;font-size:13px">${text}</span>
  </div>`
}

function credBox(label: string, value: string, mono = false) {
  return `<div style="margin-bottom:14px">
    <div style="font-size:11px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:4px">${label}</div>
    <div style="font-size:14px;color:#e8e8e8;font-weight:600${mono ? ";font-family:monospace;background:#1a1a1a;padding:7px 12px;border-radius:6px;display:inline-block" : ""}">${value}</div>
  </div>`
}

//  Email templates 

function welcomeTemplate(d: any) {
  return {
    subject: `Your ${d.businessName} AI platform is ready`,
    html: layout(`
      <tr><td style="background:linear-gradient(135deg,#e05555,#c0392b);padding:28px 32px;text-align:center">
        <h1 style="margin:0;color:#fff;font-size:21px;font-weight:800">Your platform is live.</h1>
        <p style="margin:8px 0 0;color:rgba(255,255,255,0.75);font-size:13px">${d.businessName} — powered by creAIve Labs</p>
      </td></tr>
      <tr><td style="padding:28px 32px">
        <p style="margin:0 0 20px;color:#aaa;font-size:14px;line-height:1.6">Your AI platform for <strong style="color:#e8e8e8">${d.businessName}</strong> has been built and is live. Your AI phone receptionist is already answering calls. Set your password with the button below, then log in with this email.</p>
        <div style="background:#111;border:1px solid #1a1a1a;border-radius:8px;padding:20px;margin-bottom:20px">
          ${credBox("Login Email", d.email)}
        </div>
        ${d.setupLink ? btn("Set your password", d.setupLink) : `<p style="margin:0 0 16px;color:#aaa;font-size:13px">Open the login page, choose <strong>Forgot password</strong> and enter this email to set your password.</p>`}
        <div style="margin-top:12px">${btn("Log in to your dashboard", `${APP_URL}/login`)}</div>
        <div style="background:#111;border:1px solid #1a1a1a;border-radius:8px;padding:20px;margin-top:20px">
          <div style="font-size:11px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:10px">What's ready</div>
          ${check("AI phone receptionist — live and answering calls")}
          ${check(`Custom dashboard built for ${d.businessType ?? "your business"}`)}
          ${check("SMS automation — reminders, follow-ups, campaigns")}
          ${check("Customer CRM with full history")}
          ${check("Invoicing with Stripe payment links")}
        </div>
        <p style="margin:20px 0 0;color:#555;font-size:12px">Questions? Reply to this email or reach us at <a href="mailto:hello@creaivelabs.com" style="color:#e05555">hello@creaivelabs.com</a></p>
      </td></tr>`, `Your ${d.businessName} platform is live — log in now`)
  }
}

function invoiceTemplate(d: any) {
  return {
    subject: `Invoice #${d.invoiceNumber} — $${d.amount} due`,
    html: layout(`
      <tr><td style="padding:28px 32px;border-bottom:1px solid #1a1a1a">
        <h2 style="margin:0 0 4px;color:#e8e8e8;font-size:18px;font-weight:800">Invoice #${d.invoiceNumber}</h2>
        <p style="margin:0;color:#555;font-size:13px">From ${d.businessName}</p>
      </td></tr>
      <tr><td style="padding:28px 32px">
        <div style="background:#111;border:1px solid #1a1a1a;border-radius:8px;padding:20px;margin-bottom:20px;text-align:center">
          <div style="font-size:11px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:6px">Amount Due</div>
          <div style="font-size:32px;font-weight:900;color:#e8e8e8">$${d.amount}</div>
          ${d.dueDate ? `<div style="font-size:12px;color:#888;margin-top:4px">Due ${d.dueDate}</div>` : ""}
        </div>
        ${d.lineItems ? `
        <div style="background:#111;border:1px solid #1a1a1a;border-radius:8px;padding:16px;margin-bottom:20px">
          <div style="font-size:11px;font-weight:700;color:#555;text-transform:uppercase;letter-spacing:0.8px;margin-bottom:10px">Services</div>
          ${d.lineItems.map((item: any) => `
          <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #1a1a1a">
            <span style="font-size:13px;color:#aaa">${item.description}</span>
            <span style="font-size:13px;color:#e8e8e8;font-weight:600">$${item.amount}</span>
          </div>`).join("")}
        </div>` : ""}
        ${d.paymentLink ? btn("Pay Now", d.paymentLink) : ""}
        ${d.notes ? `<p style="margin:16px 0 0;color:#555;font-size:12px">${d.notes}</p>` : ""}
      </td></tr>`, `Invoice $${d.amount} from ${d.businessName}`)
  }
}

function appointmentReminderTemplate(d: any) {
  return {
    subject: `Reminder: Your appointment at ${d.businessName} — ${d.date}`,
    html: layout(`
      <tr><td style="padding:28px 32px;border-bottom:1px solid #1a1a1a;text-align:center">
        <div style="font-size:36px;margin-bottom:8px">&#128197;</div>
        <h2 style="margin:0;color:#e8e8e8;font-size:18px;font-weight:800">Appointment Reminder</h2>
        <p style="margin:6px 0 0;color:#555;font-size:13px">${d.businessName}</p>
      </td></tr>
      <tr><td style="padding:28px 32px">
        <div style="background:#111;border:1px solid #1a1a1a;border-radius:8px;padding:20px;margin-bottom:20px">
          ${d.customerName ? credBox("Name", d.customerName) : ""}
          ${credBox("Service", d.service)}
          ${credBox("Date", d.date)}
          ${d.time ? credBox("Time", d.time) : ""}
          ${d.address ? credBox("Address", d.address) : ""}
        </div>
        <p style="margin:0;color:#aaa;font-size:13px;line-height:1.6">To cancel or reschedule, reply to this email or call us directly.</p>
      </td></tr>`, `Reminder: ${d.service} at ${d.businessName} on ${d.date}`)
  }
}

function reviewRequestTemplate(d: any) {
  return {
    subject: `How was your experience at ${d.businessName}?`,
    html: layout(`
      <tr><td style="padding:28px 32px;text-align:center;border-bottom:1px solid #1a1a1a">
        <h2 style="margin:0;color:#e8e8e8;font-size:18px;font-weight:800">How did we do?</h2>
        <p style="margin:8px 0 0;color:#555;font-size:13px">Your feedback means everything to ${d.businessName}</p>
      </td></tr>
      <tr><td style="padding:28px 32px;text-align:center">
        <p style="margin:0 0 20px;color:#aaa;font-size:14px;line-height:1.6">
          Hi ${d.customerName ?? "there"}, thank you for visiting <strong style="color:#e8e8e8">${d.businessName}</strong>. We'd love to hear about your experience.
        </p>
        ${btn("Leave a Review", d.reviewLink ?? `https://search.google.com/local/reviews`)}
        <p style="margin:20px 0 0;color:#555;font-size:12px">Takes less than a minute. It helps other customers find us.</p>
      </td></tr>`, `How was your visit to ${d.businessName}?`)
  }
}

function passwordResetTemplate(d: any) {
  return {
    subject: `Reset your creAIve Labs password`,
    html: layout(`
      <tr><td style="padding:28px 32px;text-align:center;border-bottom:1px solid #1a1a1a">
        <h2 style="margin:0;color:#e8e8e8;font-size:18px;font-weight:800">Password Reset</h2>
      </td></tr>
      <tr><td style="padding:28px 32px">
        <p style="margin:0 0 20px;color:#aaa;font-size:14px;line-height:1.6">
          Click the button below to reset your password. This link expires in 1 hour.
        </p>
        ${btn("Reset Password", d.resetLink)}
        <p style="margin:16px 0 0;color:#555;font-size:12px">If you didn't request this, ignore this email. Your password won't change.</p>
      </td></tr>`, "Reset your creAIve Labs password")
  }
}

function customTemplate(d: any) {
  return {
    subject: d.subject,
    html: d.html ?? layout(`<tr><td style="padding:28px 32px"><p style="color:#aaa;font-size:14px;line-height:1.6">${d.text ?? ""}</p></td></tr>`)
  }
}

//  Route handler 
export async function POST(req: NextRequest) {
  // Internal only: called server-to-server by /api/pipeline. Without this
  // check anyone could send email as hello@creaivelabs.com.
  const secret = process.env.CRON_SECRET?.trim()
  if (!secret || req.headers.get("x-internal-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  if (!process.env.RESEND_API_KEY) {
    return NextResponse.json({ error: "RESEND_API_KEY not configured" }, { status: 500 })
  }

  const resend = new Resend(process.env.RESEND_API_KEY)

  try {
    const body = await req.json()
    const { to, type, data = {}, replyTo } = body

    if (!to || !type) {
      return NextResponse.json({ error: "to and type are required" }, { status: 400 })
    }

    const templates: Record<string, (d: any) => { subject: string; html: string }> = {
      welcome:              welcomeTemplate,
      invoice:              invoiceTemplate,
      appointment_reminder: appointmentReminderTemplate,
      review_request:       reviewRequestTemplate,
      password_reset:       passwordResetTemplate,
      custom:               customTemplate,
    }

    const template = templates[type]
    if (!template) {
      return NextResponse.json({ error: `Unknown type: ${type}. Valid: ${Object.keys(templates).join(", ")}` }, { status: 400 })
    }

    const { subject, html } = template(data)

    const result = await resend.emails.send({
      from: FROM,
      to: Array.isArray(to) ? to : [to],
      subject,
      html,
      ...(replyTo ? { replyTo } : {}),
    })

    if (result.error) {
      return NextResponse.json({ error: result.error.message }, { status: 500 })
    }

    return NextResponse.json({ ok: true, id: result.data?.id })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
