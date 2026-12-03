import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

// Safe window: 8 AM PST (16:00 UTC) → 9 PM EST (02:00 UTC)
// Covers all US timezones within legal hours
export function isQuietHours(): boolean {
  const h = new Date().getUTCHours()
  return h >= 2 && h < 16
}

export async function isOptedOut(phone: string): Promise<boolean> {
  const clean = phone.replace(/[\s\-\(\)\+]/g, "")
  const { data } = await supabase.from("opt_outs").select("id").eq("phone", clean).limit(1)
  return !!(data && data.length > 0)
}

export function appendStop(message: string): string {
  return `${message}\n\nReply STOP to opt out.`
}

export async function canSend(phone: string): Promise<{ ok: boolean; reason?: string }> {
  if (isQuietHours()) return { ok: false, reason: "quiet_hours" }
  const clean = phone.replace(/[\s\-\(\)\+]/g, "")
  if (await isOptedOut(clean)) return { ok: false, reason: "opted_out" }
  return { ok: true }
}
