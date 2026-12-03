// k6 load test for the Intelligence Runtime. Measures, never guesses.
//   k6 run -e BASE=https://app.creaivelabs.com -e TOKEN=... -e TENANT=... backend/loadtests/intelligence.js
// Scenarios hit only token-free paths: health, deterministic DB answers (SQL-first),
// and tool discovery via execute on DB_QUERY intents. No LLM spend.
import http from "k6/http"
import { check } from "k6"

const BASE = __ENV.BASE || "https://app.creaivelabs.com"
const H = { "Content-Type": "application/json", "x-intelligence-token": __ENV.TOKEN || "", "x-tenant-id": __ENV.TENANT || "" }

export const options = {
  scenarios: {
    health: { executor: "constant-arrival-rate", rate: 20, timeUnit: "1s", duration: "1m", preAllocatedVUs: 20, exec: "health" },
    deterministic: { executor: "ramping-arrival-rate", startRate: 1, timeUnit: "1s", preAllocatedVUs: 30,
      stages: [{ target: 5, duration: "30s" }, { target: 10, duration: "1m" }, { target: 0, duration: "15s" }], exec: "deterministic" },
  },
  thresholds: { "http_req_failed{scenario:health}": ["rate<0.01"], "http_req_duration{scenario:deterministic}": ["p(95)<3000"] },
}

export function health() {
  check(http.get(`${BASE}/api/intelligence/health`), { "health 200": (r) => r.status === 200 })
}

export function deterministic() {
  const r = http.post(`${BASE}/api/intelligence/v1/execute`, JSON.stringify({ feature: "loadtest", message: "How many reservations do we have tomorrow?" }), { headers: H })
  check(r, { "execute 200": (x) => x.status === 200, "no model cost": (x) => x.status !== 200 || JSON.parse(x.body).cost_usd === 0 })
}
