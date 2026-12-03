// API safety contract (default deny). Every /api route needs a verified login unless it is listed here.
// Adding a route to PUBLIC or MACHINE is a deliberate decision with a reason; everything else requires a session.

// Open to anyone: health checks, beacons, OAuth callbacks, public ordering, booking, signup, estimate signing,
// applicant demo start. These never return one business's private data to a caller who is not signed in.
export const PUBLIC: string[] = [
  "/api/health", "/api/ops/ping", "/api/ops/beacon", "/api/signup", "/api/demo/start", "/api/book", "/api/order/submit", "/api/order/menu",
  "/api/estimate/sign", "/api/services", "/api/music/search", "/api/notify/opened", "/api/notify/event",
  "/api/google-ads/callback", "/api/meta/callback", "/api/tiktok/callback", "/api/listings/gbp/callback", "/api/auth", "/api/public",
  "/api/build-business/status", "/api/stripe/checkout",
]

// Machine traffic that proves itself with its own secret or signature (checked inside the route).
export const MACHINE: string[] = [
  "/api/cron", "/api/retell-webhook", "/api/stripe-webhook", "/api/twilio", "/api/contractor-webhook", "/api/landscaping-webhook",
  "/api/intelligence", "/api/notify/dispatch", "/api/retell", "/api/customer-profile", "/api/grooming/deposit-link", "/api/restaurant/check-availability",
  // Python functions (they check their own tokens): computer-vision measuring and the ops metrics reader
  "/api/cnn_measure", "/api/cv_measure", "/api/ops_metrics",
]

const match = (list: string[], path: string) => list.some((p) => path === p || path.startsWith(p + "/"))
export const isPublic = (path: string) => match(PUBLIC, path)
export const isMachine = (path: string) => match(MACHINE, path)

// Headers the proxy sets after verifying the login; any copy sent by a client is removed first.
export const AUTH_USER = "x-auth-user-id"
export const AUTH_TENANT = "x-auth-tenant-id"
export const AUTH_ROLE = "x-auth-role"
