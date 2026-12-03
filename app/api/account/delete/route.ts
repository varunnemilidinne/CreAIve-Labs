import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { Resend } from "resend"
import { recordEvent } from "@/lib/ops-events"

export const dynamic = "force-dynamic"

// In-app account deletion (App Store guideline 5.1.1(v)).
// The signed-in user confirms; their login is disabled immediately, their
// push devices are removed, and the team is emailed to purge the business
// data within 7 days (the timeline stated on /delete-account).
export async function POST(req: NextRequest) {
  const token = req.headers.get("authorization")?.replace("Bearer ", "")
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const admin = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
    process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
  const { data: { user } } = await admin.auth.getUser(token)
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const { confirm } = await req.json().catch(() => ({}))
  if (confirm !== "DELETE") return NextResponse.json({ error: "Type DELETE to confirm" }, { status: 400 })

  const { data: profile } = await admin.from("profiles").select("tenant_id, role").eq("id", user.id).maybeSingle()
  const requestedAt = new Date().toISOString()

  const { error } = await admin.auth.admin.updateUserById(user.id, {
    ban_duration: "876000h",
    app_metadata: { ...(user.app_metadata ?? {}), deletion_requested_at: requestedAt },
  })
  if (error) return NextResponse.json({ error: "Could not delete the account. Please email hello@creaivelabs.com." }, { status: 500 })

  await admin.from("push_subscriptions").delete().eq("user_id", user.id)
  await recordEvent({ kind: "api", name: "account_deletion", path: "/api/account/delete", ok: true, meta: { user: user.id, tenant: profile?.tenant_id ?? null } })

  if (process.env.RESEND_API_KEY) {
    try {
      await new Resend(process.env.RESEND_API_KEY).emails.send({
        from: process.env.RESEND_FROM_EMAIL ?? "hello@creaivelabs.com",
        to: "hello@creaivelabs.com",
        subject: `Account deletion: ${user.email ?? user.id}`,
        text: `Deletion requested in the app at ${requestedAt}.\n\nUser: ${user.email ?? "(no email)"} (${user.id})\nRole: ${profile?.role ?? "-"}\nBusiness (tenant): ${profile?.tenant_id ?? "-"}\n\nLogin is already disabled. Purge the user and business data within 7 days.`,
      })
    } catch {}
  }

  return NextResponse.json({ ok: true })
}
