// Runs the shared OS record vectors against lib/os/records.ts (Node type stripping).
// node tests/os/records-vectors.mjs
import fs from "node:fs"
import assert from "node:assert/strict"
import * as R from "../../lib/os/records.ts"

const dir = new URL("../../backend/tests/fixtures/", import.meta.url)
const vec = JSON.parse(fs.readFileSync(new URL("os_record_vectors.json", dir)))
const bp = JSON.parse(fs.readFileSync(new URL(vec.blueprint, dir)))
const ent = Object.fromEntries(bp.entities.map((e) => [e.id, e]))
let n = 0
for (const c of vec.validate) {
  const { clean, errors } = R.validateRecord(ent[c.entity], c.data, c.partial ?? false)
  assert.deepEqual(errors, c.errors, JSON.stringify(c.data)); if (c.clean) assert.deepEqual(clean, c.clean); n++
}
for (const c of vec.status) { assert.deepEqual(R.validateStatus(ent[c.entity], c.status), [c.result, c.error]); n++ }
for (const c of vec.out_of_range) { assert.deepEqual(R.outOfRange(ent[c.entity], c.data).map((f) => f.field), c.fields); n++ }
for (const c of vec.next) { assert.equal(R.nextOccurrence(c.day, c.repeat), c.result); n++ }
for (const c of vec.template) { assert.equal(R.renderTemplate(c.template, c.data, c.extras), c.result); n++ }
const fired = R.triggered(bp, "visit", { ph: 7.4 }, "in_progress", "completed", [], R.outOfRange(ent.visit, { ph: 7.9 }))
assert.deepEqual(fired.map((a) => a.id).sort(), ["flag_chemistry", "invoice_on_repair", "text_readings"]); n++
const est = R.triggered(bp, "estimate", {}, "sent", "approved", [], []).filter((a) => a.action === "create_record")
assert.deepEqual(R.mapRecord(est[0], { summary: "Pump", customer: "c" }, "2026-09-26"), { customer: "c", notes: "Pump", scheduled_for: "2026-09-26", visit_type: "Repair" }); n++
console.log(`os record vectors: ${n} passed`)
