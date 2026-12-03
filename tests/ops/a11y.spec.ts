import { test, expect } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import fs from "node:fs"

// Accessibility (checklist 40): WCAG 2.2 AA scan with axe-core.
// Records violation counts per page to ops-a11y.json for the ops dashboard.
const PAGES = ["https://creaivelabs.com", "https://app.creaivelabs.com/signup", "https://app.creaivelabs.com/login"]

for (const url of PAGES) {
  test(`accessibility: ${url}`, async ({ page }) => {
    await page.goto(url)
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()
    const count = (lvl: string) => r.violations.filter((v) => v.impact === lvl).reduce((n, v) => n + v.nodes.length, 0)
    // One file per page: tests run in parallel workers.
    const summary = { url, critical: count("critical"), serious: count("serious"), moderate: count("moderate"), minor: count("minor"), rules: r.violations.map((v) => v.id) }
    fs.mkdirSync("ops-a11y", { recursive: true })
    fs.writeFileSync(`ops-a11y/${encodeURIComponent(url)}.json`, JSON.stringify(summary))
    expect(count("critical")).toBe(0)
  })
}
