// Verifies a Supabase access token without a network call (ES256 keys from the project's JWKS, cached),
// then resolves the user's business and role from their profile (cached briefly).
import { createRemoteJWKSet, jwtVerify } from "jose"
import { createClient, type SupabaseClient } from "@supabase/supabase-js"

const clean = (v?: string) => (v ?? "").replace(/\\n/g, "").trim()
const URL_ = () => clean(process.env.NEXT_PUBLIC_SUPABASE_URL)
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null
let db: SupabaseClient | null = null
const profiles = new Map<string, { tenantId: string | null; role: string | null; at: number }>()

export type Verified = { userId: string; tenantId: string | null; role: string | null }

export async function verifyAccessToken(token: string): Promise<Verified | null> {
  if (!URL_()) return null
  jwks ??= createRemoteJWKSet(new URL(`${URL_()}/auth/v1/.well-known/jwks.json`), { cacheMaxAge: 10 * 60_000 })
  let userId: string | null = null
  try {
    const { payload } = await jwtVerify(token, jwks, { issuer: `${URL_()}/auth/v1`, audience: "authenticated" })
    userId = typeof payload.sub === "string" ? payload.sub : null
  } catch {
    return null
  }
  if (!userId) return null
  const hit = profiles.get(userId)
  if (hit && Date.now() - hit.at < 60_000) return { userId, tenantId: hit.tenantId, role: hit.role }
  db ??= createClient(URL_(), clean(process.env.SUPABASE_SERVICE_ROLE_KEY), { auth: { autoRefreshToken: false, persistSession: false } })
  const { data } = await db.from("profiles").select("tenant_id, role").eq("id", userId).maybeSingle()
  const v = { tenantId: (data?.tenant_id as string) ?? null, role: (data?.role as string) ?? null, at: Date.now() }
  profiles.set(userId, v)
  if (profiles.size > 5000) profiles.clear()
  return { userId, tenantId: v.tenantId, role: v.role }
}
