// One-time "set your password" link for new accounts, so a password is never sent by SMS or email.
// It opens /auth/reset-password (the same page "Forgot password" uses) and expires per the Supabase
// email-link expiry. If it cannot be made, messages point the person to "Forgot password" instead.
import type { SupabaseClient } from "@supabase/supabase-js"

export async function passwordSetupLink(admin: SupabaseClient, email: string): Promise<string | null> {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "https://app.creaivelabs.com").replace(/\/$/, "")
  try {
    const { data, error } = await admin.auth.admin.generateLink({
      type: "recovery",
      email,
      options: { redirectTo: `${appUrl}/auth/reset-password` },
    })
    if (error) return null
    return data?.properties?.action_link ?? null
  } catch {
    return null
  }
}
