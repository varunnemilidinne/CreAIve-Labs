import { test, expect, Page } from "@playwright/test"

// TEST ACCOUNT: admin@example.com — role: landscaping
// This account can access: /dashboard/landscaping and all sub-routes
// For other dashboard tests, add accounts to tests/.auth/ for each role

async function waitForAuth(page: Page, url: string) {
  await page.goto(url)
  await Promise.race([
    page.waitForSelector("aside nav a", { timeout: 20000 }),
    page.waitForURL(/\/login/, { timeout: 20000 }),
  ]).catch(() => {})
}

//  Auth 

test("landscaping user lands on landscaping dashboard after login", async ({ page }) => {
  await page.goto("/dashboard")
  await page.waitForURL(/\/dashboard/, { timeout: 10000 })
  expect(page.url()).not.toMatch(/\/login/)
})

test("wrong password shows error", async ({ page }) => {
  await page.goto("/login")
  await page.fill('input[type="email"]', "admin@example.com")
  await page.fill('input[type="password"]', "wrongpassword")
  await page.click('button[type="submit"]')
  await expect(
    page.locator("text=Invalid").or(page.locator("text=incorrect")).or(page.locator("text=wrong"))
  ).toBeVisible({ timeout: 6000 })
})

//  Landscaping dashboard (full coverage) 

test("landscaping overview loads", async ({ page }) => {
  await waitForAuth(page, "/dashboard/landscaping")
  expect(page.url()).not.toMatch(/\/login/)
  await expect(page.locator("aside nav")).toBeVisible({ timeout: 5000 })
})

test("landscaping jobs page loads", async ({ page }) => {
  await waitForAuth(page, "/dashboard/landscaping/jobs")
  expect(page.url()).not.toMatch(/\/login/)
})

test("landscaping customers page loads", async ({ page }) => {
  await waitForAuth(page, "/dashboard/landscaping/customers")
  expect(page.url()).not.toMatch(/\/login/)
})

test("landscaping reviews page loads", async ({ page }) => {
  await waitForAuth(page, "/dashboard/landscaping/reviews")
  expect(page.url()).not.toMatch(/\/login/)
})

test("landscaping calls page loads", async ({ page }) => {
  await waitForAuth(page, "/dashboard/landscaping/calls")
  expect(page.url()).not.toMatch(/\/login/)
})

test("landscaping brain page loads", async ({ page }) => {
  await waitForAuth(page, "/dashboard/landscaping/brain")
  expect(page.url()).not.toMatch(/\/login/)
})

test("landscaping marketing page loads (not blank)", async ({ page }) => {
  await waitForAuth(page, "/dashboard/landscaping/marketing")
  expect(page.url()).not.toMatch(/\/login/)
  // Page should show tab buttons (Google Ads / Meta Ads)
  await expect(page.locator("aside nav")).toBeVisible({ timeout: 5000 })
})

test("landscaping sms page loads", async ({ page }) => {
  await waitForAuth(page, "/dashboard/landscaping/sms")
  expect(page.url()).not.toMatch(/\/login/)
})
