// Fails CI when a dashboard menu links to a page that does not exist.
// Reads every app/dashboard/<name>/layout.tsx, collects "/dashboard/..." links, and checks that each one
// resolves to a page.tsx (static folders, or [param] folders for dynamic segments).
// Run: node tests/nav/menu-links.mjs
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = fileURLToPath(new URL("../../", import.meta.url))
const DASH = join(ROOT, "app/dashboard")

function resolves(dir, segs) {
  if (segs.length === 0) return existsSync(join(dir, "page.tsx"))
  if (!existsSync(dir)) return false
  const [head, ...rest] = segs
  if (existsSync(join(dir, head)) && resolves(join(dir, head), rest)) return true
  // dynamic folder like [id] or [feature]
  return readdirSync(dir).some((n) => /^\[.+\]$/.test(n) && statSync(join(dir, n)).isDirectory() && resolves(join(dir, n), rest))
}

const broken = []
let checked = 0
for (const name of readdirSync(DASH)) {
  const layout = join(DASH, name, "layout.tsx")
  if (!existsSync(layout)) continue
  const src = readFileSync(layout, "utf8")
  const links = new Set([...src.matchAll(/["`](\/dashboard\/[A-Za-z0-9_&\-/]*)["`?]/g)].map((m) => m[1].replace(/\/+$/, "")))
  for (const href of links) {
    if (href.includes("${")) continue
    checked++
    const segs = href.split("/").filter(Boolean).slice(1) // drop "dashboard"
    if (!resolves(DASH, segs)) broken.push(`${name}/layout.tsx -> ${href}`)
  }
}

if (broken.length) {
  console.error(`Menu links with no page (${broken.length}):\n  ` + broken.join("\n  "))
  process.exit(1)
}
console.log(`ok: all ${checked} dashboard menu links have a page`)
