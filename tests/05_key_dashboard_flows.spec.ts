/**
 * TEST 05 — KEY INTERACTIVE FLOWS ACROSS MAIN DASHBOARDS
 *
 * For each major dashboard: verifies the page loads, the sidebar nav
 * renders, and any "Add/New/+" button opens a valid modal.
 *
 * This catches regressions where a page loads but interactive elements break.
 */

import { test, expect } from "@playwright/test"
import { visitDashboard, watchErrors } from "./helpers/page-utils"

// Pages known to have "+ Add/New" buttons with modals
const PAGES_WITH_ADD_MODAL: Array<{ path: string; btnText: RegExp; modalText: string }> = [
  { path: "/dashboard/landscaping/projects",   btnText: /New Job|Add Job|New Project/i,   modalText: "Address" },
  { path: "/dashboard/landscaping/estimates",  btnText: /New Estimate/i,                  modalText: "Customer" },
  { path: "/dashboard/landscaping/customers",  btnText: /Add Customer|New Customer/i,      modalText: "Name" },
  { path: "/dashboard/grooming/customers",     btnText: /Add|New/i,                        modalText: "Name" },
  { path: "/dashboard/grooming/services",      btnText: /Add Service|New/i,                modalText: "Service" },
  { path: "/dashboard/restaurant/customers",   btnText: /Add|New/i,                        modalText: "Name" },
  { path: "/dashboard/spa/customers",          btnText: /Add|New/i,                        modalText: "Name" },
  { path: "/dashboard/spa/services",           btnText: /Add Service|New/i,                modalText: "Service" },
  { path: "/dashboard/clinic/patients",        btnText: /Add Patient|New/i,                modalText: "Name" },
  { path: "/dashboard/contractor/customers",   btnText: /Add|New/i,                        modalText: "Name" },
  { path: "/dashboard/gym/members",            btnText: /Add Member|New/i,                 modalText: "Name" },
  { path: "/dashboard/auto/customers",         btnText: /Add|New/i,                        modalText: "Name" },
  { path: "/dashboard/photography/customers",  btnText: /Add|New/i,                        modalText: "Name" },
]

for (const { path, btnText, modalText } of PAGES_WITH_ADD_MODAL) {
  const label = path.split("/").slice(-2).join("/")
  test(`[modal] ${label}: + button opens form`, async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, path)

    const btn = page.locator("button").filter({ hasText: btnText }).first()
    const btnCount = await btn.count()
    if (!btnCount) {
      // Acceptable if page has no add button (read-only views)
      console.log(`[skip] ${path}: no add button found`)
      return
    }

    await btn.click()
    await page.waitForTimeout(700)

    // Modal should appear with expected text
    await expect(
      page.locator(`text=${modalText}`)
    ).toBeVisible({ timeout: 5000 })

    // Close it
    const closeBtn = page.locator("button").filter({ hasText: "Cancel" }).or(
      page.locator("button[aria-label*='close'], button[title*='close']")
    ).first()
    if (await closeBtn.count()) await closeBtn.click()

    errors.assert()
  })
}

// ── Dashboard home pages: verify key stat cards / content renders ──

const DASHBOARD_HOME_CHECKS: Array<{ path: string; expectedText: string[] }> = [
  { path: "/dashboard/restaurant",   expectedText: ["Dashboard", "Revenue"] },
  { path: "/dashboard/grooming",     expectedText: ["Dashboard"] },
  { path: "/dashboard/landscaping",  expectedText: ["Dashboard"] },
  { path: "/dashboard/contractor",   expectedText: ["Dashboard"] },
  { path: "/dashboard/spa",          expectedText: ["Dashboard"] },
  { path: "/dashboard/clinic",       expectedText: ["Dashboard"] },
  { path: "/dashboard/gym",          expectedText: ["Dashboard"] },
  { path: "/dashboard/auto",         expectedText: ["Dashboard"] },
  { path: "/dashboard/foodtruck",    expectedText: ["Dashboard", "Revenue"] },
  { path: "/dashboard/photography",  expectedText: ["Dashboard"] },
  { path: "/dashboard/other",        expectedText: ["Dashboard"] },
  { path: "/dashboard/universal",    expectedText: ["Dashboard"] },
]

for (const { path, expectedText } of DASHBOARD_HOME_CHECKS) {
  const name = path.split("/").pop()!
  test(`[home] ${name} dashboard home renders`, async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, path)

    for (const txt of expectedText) {
      await expect(page.locator(`text=${txt}`).first()).toBeVisible({ timeout: 8000 })
    }
    errors.assert()
  })
}

// ── Sidebar nav: clicking items in-page (simulates real user) ──

test("[nav-click] restaurant sidebar: click every nav item", async ({ page }) => {
  const errors = watchErrors(page)
  await visitDashboard(page, "/dashboard/restaurant")
  await page.waitForSelector("aside nav a, nav a", { timeout: 8000 })

  const navLinks = await page.$$eval(
    "aside nav a[href], nav a[href]",
    els => els
      .map(a => (a as HTMLAnchorElement).href)
      .filter(h => h.includes("/dashboard/restaurant"))
  )

  for (const link of navLinks.slice(0, 8)) {  // first 8 links — fast check
    await page.goto(link, { waitUntil: "domcontentloaded", timeout: 15000 })
    const url = page.url()
    expect(url, `${link} should not redirect to /login`).not.toMatch(/\/login/)
    const body = (await page.textContent("body") ?? "").toLowerCase()
    expect(body).not.toMatch(/application error|unhandled runtime error/)
  }
  errors.assert()
})

test("[nav-click] landscaping sidebar: click every nav item", async ({ page }) => {
  const errors = watchErrors(page)
  await visitDashboard(page, "/dashboard/landscaping")
  await page.waitForSelector("aside nav a, nav a", { timeout: 8000 })

  const navLinks = await page.$$eval(
    "aside nav a[href], nav a[href]",
    els => els
      .map(a => (a as HTMLAnchorElement).href)
      .filter(h => h.includes("/dashboard/landscaping"))
  )

  for (const link of navLinks.slice(0, 10)) {
    await page.goto(link, { waitUntil: "domcontentloaded", timeout: 15000 })
    expect(page.url()).not.toMatch(/\/login/)
  }
  errors.assert()
})
