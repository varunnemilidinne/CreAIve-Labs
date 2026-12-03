import { test, expect } from "@playwright/test"

// Critical user journeys (checklist 1 and 44), read-only.
const SITE = "https://creaivelabs.com"
const APP = "https://app.creaivelabs.com"

test("company site loads with header and hero", async ({ page }) => {
  await page.goto(SITE)
  await expect(page.getByRole("button", { name: /Business/ }).first()).toBeVisible()
  await expect(page.locator("h1").first()).toBeVisible()
})

test("business search hands the description to app signup", async ({ page }) => {
  await page.route(`${APP}/**`, (r) => r.fulfill({ status: 200, contentType: "text/html", body: "<p>stub</p>" }))
  await page.goto(SITE)
  await page.locator("nav button[aria-expanded]").first().hover()
  await page.getByLabel("Search your trade").fill("mobile dog wash, Tulsa OK")
  await Promise.all([page.waitForURL(/app\.creaivelabs\.com\/signup/), page.keyboard.press("Enter")])
  expect(new URL(page.url()).searchParams.get("describe")).toBe("mobile dog wash, Tulsa OK")
})

test("signup: pick a type, required fields enforced, prefill works", async ({ page }) => {
  await page.goto(`${APP}/signup`)
  await expect(page.getByText("What type of business do you run?")).toBeVisible()
  await page.getByText("Landscaping", { exact: true }).first().click()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("Fill in the required fields to continue.")).toBeVisible()
  await page.goto(`${APP}/signup?describe=${encodeURIComponent("Mobile dog wash, Tulsa OK")}`)
  await expect(page.locator("textarea")).toHaveValue("Mobile dog wash, Tulsa OK")
})

test("login page rejects a wrong password", async ({ page }) => {
  await page.goto(`${APP}/login`)
  await page.locator('input[type="email"]').fill("nobody@example.com")
  await page.locator('input[type="password"]').fill("wrong-password-123")
  await page.locator('button[type="submit"], button:has-text("Sign in"), button:has-text("Log in")').first().click()
  await expect(page).toHaveURL(/\/login/)
})
