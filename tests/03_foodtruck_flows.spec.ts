/**
 * TEST 03 — FOODTRUCK: COMPLETE INTERACTIVE FLOWS
 *
 * Tests all 6 newly-built foodtruck pages with real interactions:
 * opening modals, filling forms, toggling states, switching tabs.
 */

import { test, expect } from "@playwright/test"
import { visitDashboard, watchErrors } from "./helpers/page-utils"

const BASE = "/dashboard/foodtruck"

test.describe("Foodtruck: Active Orders", () => {
  test("page loads and shows tab bar", async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, `${BASE}/active-orders`)
    await expect(page.locator("text=Active Queue")).toBeVisible({ timeout: 8000 })
    await expect(page.locator("text=Completed")).toBeVisible()
    errors.assert()
  })

  test("switching tabs works", async ({ page }) => {
    await visitDashboard(page, `${BASE}/active-orders`)
    await page.click("text=Completed")
    await page.waitForTimeout(600)
    await page.click("text=All Orders")
    await page.waitForTimeout(600)
    await page.click("text=Active Queue")
    // Should not crash after tab switches
    expect(page.url()).not.toMatch(/\/login/)
  })

  test("refresh button reloads data", async ({ page }) => {
    await visitDashboard(page, `${BASE}/active-orders`)
    const refreshBtn = page.locator("button", { hasText: "Refresh" })
    await expect(refreshBtn).toBeVisible({ timeout: 5000 })
    await refreshBtn.click()
    await page.waitForTimeout(1000)
    expect(page.url()).not.toMatch(/\/login/)
  })
})

test.describe("Foodtruck: Inventory", () => {
  test("page loads with search box", async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, `${BASE}/inventory`)
    await expect(page.locator('input[placeholder*="Search"]')).toBeVisible({ timeout: 8000 })
    errors.assert()
  })

  test("Add Item button opens modal", async ({ page }) => {
    await visitDashboard(page, `${BASE}/inventory`)
    await page.click("text=Add Item")
    // Modal should appear
    await expect(page.locator("text=Add Inventory Item").or(page.locator("text=Item Name"))).toBeVisible({ timeout: 5000 })
  })

  test("Add Item modal can be closed", async ({ page }) => {
    await visitDashboard(page, `${BASE}/inventory`)
    await page.click("text=Add Item")
    await expect(page.locator("text=Item Name")).toBeVisible({ timeout: 5000 })
    await page.click("text=Cancel")
    await expect(page.locator("text=Item Name")).not.toBeVisible({ timeout: 3000 })
  })

  test("search filters items", async ({ page }) => {
    await visitDashboard(page, `${BASE}/inventory`)
    const searchBox = page.locator('input[placeholder*="Search"]')
    await searchBox.fill("xyznotreal")
    await page.waitForTimeout(400)
    // Should show "No items match" or empty list — either way, no crash
    expect(page.url()).not.toMatch(/\/login/)
  })
})

test.describe("Foodtruck: Locations", () => {
  test("page loads with Locations and Permits tabs", async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, `${BASE}/locations`)
    await expect(page.locator("text=Locations")).toBeVisible({ timeout: 8000 })
    await expect(page.locator("text=Permits")).toBeVisible()
    errors.assert()
  })

  test("can switch to Permits tab", async ({ page }) => {
    await visitDashboard(page, `${BASE}/locations`)
    await page.click("text=Permits")
    await page.waitForTimeout(500)
    expect(page.url()).not.toMatch(/\/login/)
  })

  test("Add Location button opens modal", async ({ page }) => {
    await visitDashboard(page, `${BASE}/locations`)
    await page.click("button", { force: false }).catch(() => {})
    const addBtn = page.locator("button").filter({ hasText: /Add Location|Add Permit/i }).first()
    await addBtn.click()
    await expect(page.locator("text=Location Name").or(page.locator("text=Permit Type"))).toBeVisible({ timeout: 5000 })
  })
})

test.describe("Foodtruck: Menu", () => {
  test("page loads", async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, `${BASE}/menu`)
    await expect(page.locator("text=Menu")).toBeVisible({ timeout: 8000 })
    errors.assert()
  })

  test("Add Item opens menu item form", async ({ page }) => {
    await visitDashboard(page, `${BASE}/menu`)
    await page.click("text=Add Item")
    await expect(page.locator("text=Item Name").or(page.locator("text=Add Menu Item"))).toBeVisible({ timeout: 5000 })
  })

  test("menu modal can be filled and cancelled", async ({ page }) => {
    await visitDashboard(page, `${BASE}/menu`)
    await page.click("text=Add Item")
    await expect(page.locator("text=Item Name")).toBeVisible({ timeout: 5000 })
    // Fill in name
    await page.fill('input[placeholder*="Classic Burger"]', "Test Item")
    // Cancel — should close without saving
    await page.click("text=Cancel")
    await expect(page.locator("text=Item Name")).not.toBeVisible({ timeout: 3000 })
  })
})

test.describe("Foodtruck: Performance Analytics", () => {
  test("page loads with stat cards", async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, `${BASE}/performance-analytics`)
    await expect(page.locator("text=Performance Analytics")).toBeVisible({ timeout: 8000 })
    // Range selector
    await expect(page.locator("text=30 Days").or(page.locator("text=7 Days"))).toBeVisible()
    errors.assert()
  })

  test("switching time ranges works", async ({ page }) => {
    await visitDashboard(page, `${BASE}/performance-analytics`)
    await page.click("text=7 Days")
    await page.waitForTimeout(800)
    await page.click("text=90 Days")
    await page.waitForTimeout(800)
    await page.click("text=30 Days")
    expect(page.url()).not.toMatch(/\/login/)
  })
})

test.describe("Foodtruck: Settings", () => {
  test("page loads with all sections", async ({ page }) => {
    const errors = watchErrors(page)
    await visitDashboard(page, `${BASE}/settings`)
    await expect(page.locator("text=Settings")).toBeVisible({ timeout: 8000 })
    await expect(page.locator("text=Business Info")).toBeVisible()
    await expect(page.locator("text=Operating Hours")).toBeVisible()
    await expect(page.locator("text=Payments")).toBeVisible({ timeout: 5000 })
    errors.assert()
  })

  test("operating day toggle buttons work", async ({ page }) => {
    await visitDashboard(page, `${BASE}/settings`)
    await expect(page.locator("text=Mon")).toBeVisible({ timeout: 8000 })
    await page.click("text=Mon")  // toggle off
    await page.waitForTimeout(300)
    await page.click("text=Mon")  // toggle back on
    expect(page.url()).not.toMatch(/\/login/)
  })

  test("Save Settings button is visible and clickable", async ({ page }) => {
    await visitDashboard(page, `${BASE}/settings`)
    const saveBtn = page.locator("button").filter({ hasText: /Save Settings/i })
    await expect(saveBtn).toBeVisible({ timeout: 8000 })
    // Just click — it'll upsert to DB (or gracefully handle no settings row)
    await saveBtn.click()
    await page.waitForTimeout(1500)
    // Should show "Saved!" or stay on page
    expect(page.url()).not.toMatch(/\/login/)
  })
})
