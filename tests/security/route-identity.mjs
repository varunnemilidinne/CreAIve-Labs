// Fails CI when an API route that uses the service-role key takes a business or user id from the
// request without tying it to the signed-in session. Run: node tests/security/route-identity.mjs
// The dashboard (/dashboard/ops > Security) runs the same rule from api/ops_metrics.py.
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join, relative } from "node:path"

const ROOT = new URL("../../", import.meta.url).pathname
const API = join(ROOT, "app/api")

// Reads an id from the request: query string, JSON body or form data.
const READS_ID = /searchParams\.get\(\s*["'](tenant_?id|tenantId|user_?id|userId|owner_id)["']|\{[^}]*\b(tenant_id|tenantId|user_id|userId|owner_id)\b[^}]*\}\s*=\s*(await\s+req\.json\(\)|body)|form(Data)?\.get\(\s*["'](tenantId|tenant_id)["']/
// Ways a route ties the id to the session, a signed OAuth state, or a machine secret.
const BOUND = /tenantFor\(|userFor\(|pinIdentity\(|sessionTenant\(|sessionUser\(|isPlatformAdmin\(|readState\(|requireAdmin|CRON_SECRET|x-retell-secret|constructEvent|auth\.tenantId\s*(!==|===)|!==\s*auth\.tenantId|tenant_id\s*!==|tenant_id:\s*auth\.tenantId/
// Public by design: the id is a public page address (booking page, table QR code, signed estimate).
const PUBLIC_BY_DESIGN = new Map([
  ["book", "public booking page reads and books by business id"],
  ["order/submit", "guest ordering from a table QR code; PATCH requires a session"],
  ["order/menu", "public menu for a table QR code"],
  ["services", "GET is the public service list; writes require a session"],
  ["build-business/status", "status poll right after signup, by business id (no private data)"],
])

function routes(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n)
    return statSync(p).isDirectory() ? routes(p) : n === "route.ts" ? [p] : []
  })
}

const failures = []
for (const file of routes(API)) {
  const rel = relative(API, file).replace(/\/route\.ts$/, "")
  const src = readFileSync(file, "utf8")
  if (!/SERVICE_ROLE|SECRET_KEY/.test(src)) continue      // anon-key clients are limited by row-level security
  if (!READS_ID.test(src) || BOUND.test(src)) continue
  if (PUBLIC_BY_DESIGN.has(rel)) continue
  failures.push(rel)
}

if (failures.length) {
  console.error(`FAIL: ${failures.length} route(s) use a business/user id from the request without checking the session:`)
  for (const f of failures) console.error("  app/api/" + f)
  console.error("Fix: use tenantFor(req, id) / userFor(req, id) / pinIdentity(req, body) from lib/api-session.ts.")
  process.exit(1)
}
console.log("ok: every service-role route ties request ids to the signed-in session")
