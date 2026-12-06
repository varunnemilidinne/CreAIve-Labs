// Fails CI when the standard menu mislays an item: every dashboard must have exactly one Overview,
// keep every link it declared, and never show two items with the same name.
// Run: node --experimental-strip-types tests/nav/standard-menu.mjs
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { standardMenu } from "../../lib/standard-menu.ts"

const DASH = join(fileURLToPath(new URL("../../", import.meta.url)), "app/dashboard")
const SKIP = new Set(["client", "services", "os", "universal"]) // not standard, or menus built from data
const problems = []
let count = 0
for (const name of readdirSync(DASH)) {
  const f = join(DASH, name, "layout.tsx")
  if (SKIP.has(name) || !existsSync(f)) continue
  const src = readFileSync(f, "utf8")
  const items = []
  for (const m of src.matchAll(/\{\s*href:\s*"(\/dashboard\/[^"]+)",\s*label:\s*"([^"]+)"([^}]*)\}/g)) {
    if (!items.some((i) => i.href === m[1])) items.push({ href: m[1], label: m[2], exact: /exact:\s*true/.test(m[3]), Icon: null })
  }
  if (items.length === 0) continue
  count++
  const groups = standardMenu([{ items }])
  const out = groups.flatMap((g) => g.items)
  const sectionOf = (href) => groups.find((g) => g.items.some((i) => i.href === href))?.label
  const seg = (href) => href.split("/").filter(Boolean).slice(2).join("/")
  // Today holds only the home page and the daily items; anything else there was misfiled.
  for (const i of groups.find((g) => g.label === "Today")?.items ?? []) {
    if (seg(i.href) && !/^(brain|setup|automations|sales|live-sales|live-revenue|revenue)$/.test(seg(i.href))) problems.push(`${name}: ${i.href} misfiled under Today`)
  }
  for (const i of items) if (seg(i.href) === "marketing" && sectionOf(i.href) !== "Marketing") problems.push(`${name}: Marketing link is under ${sectionOf(i.href)}`)
  const overviews = out.filter((i) => i.label === "Overview")
  if (overviews.length !== 1) problems.push(`${name}: ${overviews.length} Overview items (${overviews.map((o) => o.href).join(", ")})`)
  if (overviews[0] && overviews[0].href.split("/").filter(Boolean).length !== 2) problems.push(`${name}: Overview points at ${overviews[0].href}`)
  if (out.length !== items.length) problems.push(`${name}: ${items.length} links in, ${out.length} out`)
  const seen = new Set()
  for (const i of out) { if (seen.has(i.label)) problems.push(`${name}: two items named "${i.label}"`); seen.add(i.label) }
}
if (problems.length) { console.error("Standard menu problems:\n  " + problems.join("\n  ")); process.exit(1) }
console.log(`ok: standard menu is correct for ${count} dashboards`)
