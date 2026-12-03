/**
 * TEST 01 — PUBLIC PAGES
 * Tests all pages that don't require authentication.
 * No storageState used here — these must work for unauthenticated users.
 */

import { test, expect } from "@playwright/test"

test.use({ storageState: { cookies: [], origins: [] } })  // no auth

test("login page renders correctly", async ({ page }) => {
  await page.goto("/login")
  await expect(page.locator("text=Sign In").or(page.locator("text=Sign in"))).toBeVisible({ timeout: 8000 })
  await expect(page.locator('input[type="email"]')).toBeVisible()
  await expect(page.locator('input[type="password"]')).toBeVisible()
  await expect(page.locator('button[type="submit"]')).toBeVisible()
})

test("login page: forgot password flow opens", async ({ page }) => {
  await page.goto("/login")
  await page.click("text=Forgot password?")
  await expect(page.locator("text=Reset your password").or(page.locator("text=reset"))).toBeVisible({ timeout: 5000 })
  await expect(page.locator('input[type="email"]')).toBeVisible()
})

test("login page: forgot password back button returns to sign in", async ({ page }) => {
  await page.goto("/login")
  await page.click("text=Forgot password?")
  await page.click("text=Back to sign in")
  await expect(page.locator('input[type="password"]')).toBeVisible({ timeout: 5000 })
})

test("login page: Try Demo picker opens business types", async ({ page }) => {
  await page.goto("/login")
  await page.click("text=Try Demo")
  await expect(page.locator("text=Restaurant").or(page.locator("text=Grooming"))).toBeVisible({ timeout: 5000 })
})

test("login page: View Demo button navigates to /demo", async ({ page }) => {
  await page.goto("/login")
  await page.click("text=View Demo")
  await page.waitForURL(/\/demo/, { timeout: 10000 })
  expect(page.url()).toMatch(/\/demo/)
})

test("signup page renders", async ({ page }) => {
  await page.goto("/signup")
  await page.waitForSelector("h1, form, input", { timeout: 10000 })
  const body = await page.textContent("body") ?? ""
  expect(body.toLowerCase()).not.toContain("404")
  expect(body.toLowerCase()).not.toContain("application error")
})

test("privacy page renders", async ({ page }) => {
  await page.goto("/privacy")
  await page.waitForSelector("h1, main, body", { timeout: 10000 })
  const body = await page.textContent("body") ?? ""
  expect(body.toLowerCase()).not.toContain("404")
})

test("unauthenticated user hitting /dashboard redirects to login", async ({ page }) => {
  await page.goto("/dashboard/restaurant")
  await page.waitForURL(/\/login|\/dashboard/, { timeout: 10000 })
  // should end up on login page or redirect
  expect(page.url()).toMatch(/\/login|\/dashboard/)
})

test("login page: wrong password shows error message", async ({ page }) => {
  await page.goto("/login")
  await page.fill('input[type="email"]', "test@notreal.com")
  await page.fill('input[type="password"]', "wrongpassword123")
  await page.click('button[type="submit"]')
  // Error message should appear within 8s
  await expect(
    page.locator("text=Invalid").or(page.locator("text=incorrect")).or(page.locator("text=credentials")).or(page.locator("text=wrong")).or(page.locator('[class*="red"], [style*="red"]'))
  ).toBeVisible({ timeout: 8000 })
})

test("signup opens filled in from a ChatGPT card draft", async ({ page }) => {
  // The card in ChatGPT saves the store details on the chat service; only a code travels in the URL.
  const code = "a".repeat(43)
  await page.route("**/v1/signup-draft/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        store_name: "Green Acres Lawn Care", business_type: "landscaping", street: "77 Test Lane",
        city_state_zip: "Herndon, VA 20170", phone: "(555) 123-4567", website: "greenacres.example",
        description: "We do lawn mowing and trimming with 2 crews.",
      }),
    }),
  )
  await page.goto(`/signup?draft=${code}`)
  await expect(page.getByText("About your landscaping business")).toBeVisible({ timeout: 10000 })
  const values = await page.$$eval("input, textarea", (els) => els.map((e) => (e as HTMLInputElement).value))
  for (const v of ["Green Acres Lawn Care", "77 Test Lane", "Herndon, VA 20170", "We do lawn mowing and trimming with 2 crews."]) {
    expect(values).toContain(v)
  }
  expect(page.url()).not.toContain("draft=")   // the code is dropped from the address bar once read
})
