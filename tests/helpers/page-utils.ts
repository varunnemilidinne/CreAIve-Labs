import { Page, expect } from "@playwright/test"

// Attach console error + JS error listeners to a page.
// Call at the top of each test — returns a collector you can assert on.
export function watchErrors(page: Page) {
  const errors: string[] = []
  page.on("console", msg => {
    if (msg.type() === "error") errors.push(`CONSOLE ERROR: ${msg.text()}`)
  })
  page.on("pageerror", err => {
    errors.push(`JS ERROR: ${err.message}`)
  })
  return {
    assert: () => {
      const fatal = errors.filter(e =>
        !e.includes("favicon") &&
        !e.includes("net::ERR") &&
        !e.includes("hydrat") &&          // Next.js hydration warnings ok
        !e.includes("Warning:") &&
        !e.includes("supabase") &&        // ignore supabase auth noise
        !e.includes("Failed to load resource") // network in CI ok
      )
      if (fatal.length > 0) {
        throw new Error(`Page errors detected:\n${fatal.join("\n")}`)
      }
    },
    list: () => errors,
  }
}

// Navigate and wait for a dashboard page to be fully loaded.
// Fails the test if it redirects to /login (broken auth) or shows a crash.
export async function visitDashboard(page: Page, path: string, opts?: { timeout?: number }) {
  const timeout = opts?.timeout ?? 20000
  await page.goto(path, { waitUntil: "domcontentloaded", timeout })

  // Must not bounce to login
  const url = page.url()
  if (url.includes("/login")) {
    throw new Error(`${path} redirected to /login — auth or routing broken`)
  }

  // Wait for the page to render something meaningful (sidebar or main heading)
  await Promise.race([
    page.waitForSelector("aside, nav, h1, main", { timeout: timeout / 2 }),
    page.waitForSelector("[data-testid]", { timeout: timeout / 2 }),
  ]).catch(() => {})

  return page.url()
}

// Check a page loaded correctly: no redirect + no error boundary
export async function assertPageOk(page: Page, path: string) {
  const finalUrl = await visitDashboard(page, path)

  // No generic Next.js 404 or error page text
  const body = await page.textContent("body") ?? ""
  if (body.includes("404") && body.includes("not found")) {
    throw new Error(`${path} shows 404 page`)
  }
  if (body.toLowerCase().includes("application error") || body.toLowerCase().includes("unhandled error")) {
    throw new Error(`${path} shows application error`)
  }
  return finalUrl
}

// Click every nav/sidebar link on the current page and verify each loads
export async function clickAllNavLinks(page: Page, baseUrl: string) {
  const links = await page.$$eval(
    "aside a[href], nav a[href]",
    els => els.map(a => (a as HTMLAnchorElement).href)
  )
  const dashLinks = [...new Set(links.filter(l => l.includes("/dashboard/")))]

  const results: { url: string; ok: boolean; error?: string }[] = []
  for (const link of dashLinks) {
    try {
      await page.goto(link, { waitUntil: "domcontentloaded", timeout: 15000 })
      const url = page.url()
      const ok = !url.includes("/login")
      results.push({ url: link, ok, error: ok ? undefined : "redirected to login" })
    } catch (e: any) {
      results.push({ url: link, ok: false, error: e.message })
    }
    // Navigate back to base for next iteration
    await page.goto(baseUrl, { waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {})
  }
  return results
}

// Try to open the first "+ Add" / "+ New" / "Add ..." button modal on a page
export async function tryOpenAddModal(page: Page): Promise<boolean> {
  // Look for common add/create button patterns
  const btn = page.locator("button").filter({ hasText: /^(Add|New|Create|\+ Add|\+ New)/i }).first()
  const count = await btn.count()
  if (!count) return false

  await btn.click()
  // Wait briefly for a modal to appear
  await page.waitForTimeout(800)

  // Check if a modal/dialog appeared
  const modal = page.locator("role=dialog, [style*='position: fixed'], [style*='z-index: 3']")
  return (await modal.count()) > 0
}
