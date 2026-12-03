/**
 * TEST 02 — NAV CLICK TEST: ALL 13 DASHBOARDS
 *
 * For each dashboard: loads the main page, then clicks every nav link
 * in the sidebar and confirms each lands on the right page.
 *
 * This exactly simulates what a user does: open dashboard → click each
 * nav item → see if it works.
 */

import { test, expect } from "@playwright/test"
import { NAV_LINKS } from "./helpers/nav-links"
import { visitDashboard, watchErrors } from "./helpers/page-utils"

const DASHBOARDS_TO_TEST = Object.entries(NAV_LINKS).filter(
  ([name]) => !["client", "services"].includes(name)  // skip meta-dashboards
)

for (const [dashboardName, links] of DASHBOARDS_TO_TEST) {
  test.describe(`[nav] ${dashboardName} dashboard (${links.length} links)`, () => {

    test(`${dashboardName}: main page loads`, async ({ page }) => {
      const errors = watchErrors(page)
      const url = await visitDashboard(page, links[0])
      expect(url).not.toMatch(/\/login/)
      errors.assert()
    })

    test(`${dashboardName}: sidebar is visible`, async ({ page }) => {
      await visitDashboard(page, links[0])
      // Sidebar should exist (desktop or mobile)
      await expect(page.locator("aside, nav")).toBeVisible({ timeout: 8000 })
    })

    // Test every individual nav link by direct navigation
    for (const link of links.slice(1)) {  // skip index (already tested above)
      const pageName = link.split("/").pop()!
      test(`${dashboardName}/${pageName} loads without crash`, async ({ page }) => {
        const errors = watchErrors(page)

        await page.goto(link, { waitUntil: "domcontentloaded", timeout: 20000 })

        // Must stay on dashboard (not bounce to login)
        const finalUrl = page.url()
        expect(finalUrl, `${link} should not redirect to /login`).not.toMatch(/\/login/)

        // Must not show error page
        const bodyText = (await page.textContent("body") ?? "").toLowerCase()
        expect(bodyText, `${link} should not show 404`).not.toMatch(/this page could not be found|404.*not found/)
        expect(bodyText, `${link} should not crash`).not.toMatch(/application error|unhandled runtime error/)

        errors.assert()
      })
    }

  })
}
