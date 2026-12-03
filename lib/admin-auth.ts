import { createClient } from "@supabase/supabase-js"
import type { NextRequest } from "next/server"

// One admin check for every /api/admin route.
//  1. The bearer token is verified by Supabase Auth (signature + expiry),
//     never just decoded.
//  2. The user must have an admin role or be one of the owner emails.
//  3. If the user has enrolled two-factor (TOTP), the session must be aal2.

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
  process.env.SUPABASE_SERVICE_ROLE_KEY || "placeholder-key",
  { auth: { autoRefreshToken: false, persistSession: false } }
)

const ADMIN_ROLES = new Set(["admin", "superadmin", "owner"])
const OWNER_EMAILS = new Set(["hello@creaivelabs.com", "admin@example.com"])

export type AdminCheck =
  | { ok: true; userId: string; email: string }
  | { ok: false; status: 401 | 403; error: string }

function sessionAal(token: string): string | null {
  // Only read after Supabase has verified the token above.
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"))
    return typeof payload.aal === "string" ? payload.aal : null
  } catch {
    return null
  }
}

export async function requireAdminToken(token: string | null | undefined): Promise<AdminCheck> {
  if (!token) return { ok: false, status: 401, error: "Unauthorized" }
  const { data, error } = await admin.auth.getUser(token)
  const user = data?.user
  if (error || !user) return { ok: false, status: 401, error: "Invalid or expired session" }

  const { data: profile } = await admin.from("profiles").select("role").eq("id", user.id).maybeSingle()
  const email = (user.email ?? "").toLowerCase()
  if (!ADMIN_ROLES.has(profile?.role ?? "") && !OWNER_EMAILS.has(email)) {
    return { ok: false, status: 403, error: "Forbidden" }
  }

  const hasVerifiedFactor = (user.factors ?? []).some((f) => f.status === "verified")
  if (hasVerifiedFactor && sessionAal(token) !== "aal2") {
    return { ok: false, status: 403, error: "Two-factor verification required" }
  }
  return { ok: true, userId: user.id, email }
}

export function bearer(req: NextRequest): string | null {
  return req.headers.get("authorization")?.replace("Bearer ", "").trim() || null
}

export async function requireAdmin(req: NextRequest): Promise<AdminCheck> {
  return requireAdminToken(bearer(req))
}
