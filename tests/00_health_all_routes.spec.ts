/**
 * TEST 00 — HEALTH CHECK: EVERY ROUTE IN THE PRODUCT
 *
 * Visits every single URL from every nav layout.
 * Fails if ANY page:
 *   - Redirects to /login (auth broken)
 *   - Shows a Next.js 404 page
 *   - Shows "Application error" crash
 *   - Takes > 20s to respond
 *
 * This is the canary — if this passes, every link in the product works.
 */

import { test, expect } from "@playwright/test"
import { ALL_DASHBOARD_URLS } from "./helpers/nav-links"
import { assertPageOk, watchErrors } from "./helpers/page-utils"

for (const url of ALL_DASHBOARD_URLS) {
  test(`[health] ${url}`, async ({ page }) => {
    const errors = watchErrors(page)
    await assertPageOk(page, url)
    errors.assert()
  })
}
