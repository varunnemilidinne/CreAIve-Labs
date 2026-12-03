// Signed OAuth state: round-trips, and rejects unsigned, tampered and expired states.
// Run: node --experimental-strip-types tests/security/oauth-state.mjs
import assert from "node:assert/strict"
process.env.OAUTH_STATE_SECRET = "test-secret"
const { signState, readState } = await import("../../lib/oauth-state.ts")

const s = signState({ tenantId: "t-1", userId: "u-1" })
assert.equal(readState(s).tenantId, "t-1")

const unsigned = Buffer.from(JSON.stringify({ tenantId: "victim" })).toString("base64url")
assert.throws(() => readState(unsigned), /unsigned/)

const [payload, sig] = s.split(".")
const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), tenantId: "victim" })).toString("base64url")
assert.throws(() => readState(`${forged}.${sig}`), /signature/)

const realNow = Date.now
Date.now = () => realNow() + 16 * 60_000
assert.throws(() => readState(s), /expired/)
Date.now = realNow

process.env.OAUTH_STATE_SECRET = "other-secret"
assert.throws(() => readState(s), /signature/)
console.log("ok: oauth state signing")
