// The signed-in user and business for this request, as verified by the proxy (lib/api-policy.ts).
// Routes use these instead of any user or business id sent by the client.
import type { NextRequest } from "next/server"
import { AUTH_ROLE, AUTH_TENANT, AUTH_USER } from "./api-policy"

export const sessionUser = (req: NextRequest | Request): string | null => req.headers.get(AUTH_USER)
export const sessionTenant = (req: NextRequest | Request): string | null => req.headers.get(AUTH_TENANT)
export const sessionRole = (req: NextRequest | Request): string | null => req.headers.get(AUTH_ROLE)
export const isPlatformAdmin = (req: NextRequest | Request) => ["admin", "superadmin", "owner"].includes(sessionRole(req) ?? "")

// A platform admin may act on another business when the route allows it; everyone else is pinned to their own.
export function tenantFor(req: NextRequest | Request, requested?: string | null): string | null {
  const own = sessionTenant(req)
  return isPlatformAdmin(req) && requested ? requested : own
}
export function userFor(req: NextRequest | Request, requested?: string | null): string | null {
  const own = sessionUser(req)
  return isPlatformAdmin(req) && requested ? requested : own
}

// Replaces any user or business id in a request body with the signed-in user's own (only keys the client sent,
// so row inserts never gain unknown columns). Platform admins keep what they asked for.
export function pinIdentity<T>(req: NextRequest | Request, body: T): T {
  if (!body || typeof body !== "object" || Array.isArray(body)) return body
  const b = { ...(body as Record<string, unknown>) }
  for (const k of ["user_id", "userId", "uid", "owner_id"]) if (k in b) b[k] = userFor(req, b[k] as string | null)
  for (const k of ["tenant_id", "tenantId"]) if (k in b) b[k] = tenantFor(req, b[k] as string | null)
  return b as T
}
