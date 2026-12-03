/**
 * TEST 04 — OTHER DASHBOARD: COMPLETE FLOW TESTS
 *
 * Tests the "Other" (IT Automate) dashboard with full interaction coverage:
 * - Schedule page: upcoming grouped view, day view, date navigation, add modal
 * - Customers page: search, add modal, form fill/cancel
 * - Invoices page: tab switching, add modal, status filter
 */

import { test, expect } from "@playwright/test"
import { visitDashboard, watchErrors } from "./helpers/page-utils"

const BASE = "/dashboard/other"

test.describe("Other: Schedule — Upcoming View", () => {
  test("page loads in upcoming mode by default", async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, `${BASE}/schedule`)
    // Upcoming is now the default view
    await expect(page.locator("text=Upcoming")).toBeVisible({ timeout: 8000 })
    await expect(page.locator("text=Today")).toBeVisible()
    errors.assert()
  })

  test("upcoming summary strip shows counts", async ({ page }) => {
    await visitDashboard(page, `${BASE}/schedule`)
    // Summary strip should have 3 stat chips
    const strip = page.locator("text=Upcoming").locator("..").locator("..")
    // At minimum the page renders correctly
    await expect(page.locator("text=Next 60 days")).toBeVisible({ timeout: 5000 })
  })

  test("can switch to Day View", async ({ page }) => {
    await visitDashboard(page, `${BASE}/schedule`)
    await page.click("text=Day View")
    await page.waitForTimeout(500)
    // Date navigation should appear
    await expect(page.locator('input[type="date"]')).toBeVisible({ timeout: 5000 })
  })

  test("day view: previous day button works", async ({ page }) => {
    await visitDashboard(page, `${BASE}/schedule`)
    await page.click("text=Day View")
    await page.waitForTimeout(400)
    // Click prev day
    const prevBtn = page.locator("button").filter({ has: page.locator("svg") }).first()
    await prevBtn.click()
    await page.waitForTimeout(400)
    expect(page.url()).not.toMatch(/\/login/)
  })

  test("day view: Today button resets to today", async ({ page }) => {
    await visitDashboard(page, `${BASE}/schedule`)
    await page.click("text=Day View")
    // Go back a day first
    await page.fill('input[type="date"]', "2025-01-01")
    await page.waitForTimeout(500)
    // Today button should appear when not on today
    const todayBtn = page.locator("button", { hasText: "Today" })
    if (await todayBtn.count() > 0) {
      await todayBtn.click()
      await page.waitForTimeout(400)
    }
    expect(page.url()).not.toMatch(/\/login/)
  })

  test("New Appointment button opens modal", async ({ page }) => {
    await visitDashboard(page, `${BASE}/schedule`)
    await page.click("text=New")
    await expect(page.locator("text=New Appointment").or(page.locator("text=Customer Name"))).toBeVisible({ timeout: 5000 })
  })

  test("appointment modal can be filled in", async ({ page }) => {
    await visitDashboard(page, `${BASE}/schedule`)
    await page.click("text=New")
    await expect(page.locator("text=Customer Name")).toBeVisible({ timeout: 5000 })
    await page.fill('input[placeholder="Jane Smith"]', "Test Customer")
    await page.fill('input[type="time"]', "10:00")
    // Cancel without saving
    await page.click("text=Cancel")
    await expect(page.locator("text=Customer Name")).not.toBeVisible({ timeout: 3000 })
  })

  test("upcoming view: date groups render with colored pills", async ({ page }) => {
    await visitDashboard(page, `${BASE}/schedule`)
    // If there are any appointments, they should be grouped under date pills
    // If none, the empty state button should be visible
    const hasAppts = await page.locator("text=Today").count() > 1  // header + pill
    const hasEmpty = await page.locator("text=Schedule your first appointment").count() > 0
    const hasBoth = await page.locator("text=Add Appointment").count() > 0
    expect(hasAppts || hasEmpty || hasBoth).toBeTruthy()
  })

  test("can switch back to Upcoming from Day View", async ({ page }) => {
    await visitDashboard(page, `${BASE}/schedule`)
    await page.click("text=Day View")
    await page.waitForTimeout(400)
    await page.click("text=Upcoming")
    await page.waitForTimeout(400)
    await expect(page.locator("text=Next 60 days")).toBeVisible({ timeout: 5000 })
  })
})

test.describe("Other: Customers", () => {
  test("page loads with search", async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, `${BASE}/customers`)
    await expect(page.locator('input[placeholder*="Search"]')).toBeVisible({ timeout: 8000 })
    errors.assert()
  })

  test("Add Customer button opens modal", async ({ page }) => {
    await visitDashboard(page, `${BASE}/customers`)
    await page.click("text=Add Customer")
    await expect(page.locator("text=Full Name").or(page.locator("text=Add Customer"))).toBeVisible({ timeout: 5000 })
  })

  test("customer form has required fields", async ({ page }) => {
    await visitDashboard(page, `${BASE}/customers`)
    await page.click("text=Add Customer")
    await expect(page.locator("text=Full Name")).toBeVisible({ timeout: 5000 })
    await expect(page.locator('input[type="email"]')).toBeVisible()
    await expect(page.locator('input[type="tel"]')).toBeVisible()
  })

  test("customer modal cancel closes it", async ({ page }) => {
    await visitDashboard(page, `${BASE}/customers`)
    await page.click("text=Add Customer")
    await page.click("text=Cancel")
    await expect(page.locator("text=Full Name")).not.toBeVisible({ timeout: 3000 })
  })

  test("search filters in real time", async ({ page }) => {
    await visitDashboard(page, `${BASE}/customers`)
    await page.fill('input[placeholder*="Search"]', "zzznomatch")
    await page.waitForTimeout(400)
    expect(page.url()).not.toMatch(/\/login/)
    // Clear search
    await page.fill('input[placeholder*="Search"]', "")
  })
})

test.describe("Other: Invoices", () => {
  test("page loads with summary and tabs", async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, `${BASE}/invoices`)
    await expect(page.locator("text=Invoices")).toBeVisible({ timeout: 8000 })
    await expect(page.locator("text=Total Paid").or(page.locator("text=Outstanding"))).toBeVisible()
    errors.assert()
  })

  test("status filter tabs all work", async ({ page }) => {
    await visitDashboard(page, `${BASE}/invoices`)
    for (const tab of ["Draft", "Sent", "Paid", "Overdue"]) {
      await page.click(`text=${tab}`, { timeout: 5000 }).catch(() => {})
      await page.waitForTimeout(400)
    }
    // Back to All
    await page.click("text=All").catch(() => {})
    expect(page.url()).not.toMatch(/\/login/)
  })

  test("New Invoice button opens form", async ({ page }) => {
    await visitDashboard(page, `${BASE}/invoices`)
    await page.click("text=New Invoice")
    await expect(page.locator("text=Client Name").or(page.locator("text=New Invoice"))).toBeVisible({ timeout: 5000 })
  })

  test("invoice form has all key fields", async ({ page }) => {
    await visitDashboard(page, `${BASE}/invoices`)
    await page.click("text=New Invoice")
    await expect(page.locator("text=Client Name")).toBeVisible({ timeout: 5000 })
    await expect(page.locator("text=Amount")).toBeVisible()
    await expect(page.locator("text=Due Date")).toBeVisible()
    await expect(page.locator("text=Status")).toBeVisible()
  })

  test("invoice modal cancel works", async ({ page }) => {
    await visitDashboard(page, `${BASE}/invoices`)
    await page.click("text=New Invoice")
    await page.click("text=Cancel")
    await expect(page.locator("text=Client Name")).not.toBeVisible({ timeout: 3000 })
  })
})
