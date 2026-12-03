import { test, expect } from "@playwright/test"

// Fault injection (checklist 45): the signup must survive a failing or
// unreachable backend and let the user retry. Requests are intercepted, so
// no account is created.
const APP = "https://app.creaivelabs.com"

async function fillToAccount(page: import("@playwright/test").Page) {
  await page.goto(`${APP}/signup`)
  await page.getByText("Landscaping", { exact: true }).first().click()
  await page.getByPlaceholder("e.g. Green Acres Lawn Care").fill("Ops Fault Test")
  await page.getByPlaceholder("1428 Oakmont Dr").fill("1 Test St")
  await page.getByPlaceholder("Frisco, TX 75034").fill("Austin, TX 78701")
  await page.locator("textarea").fill("Fault injection test, not a real business.")
  await page.getByRole("button", { name: "Continue" }).click()
  await page.getByPlaceholder("Jordan Reyes").fill("Ops Test")
  await page.locator('input[type="tel"]').fill("5550000000")
  await page.getByPlaceholder("you@yourstore.com").fill("ops-fault@example.com")
  await page.getByPlaceholder("••••••••").fill("password123")
}

test("signup recovers from a server error", async ({ page }) => {
  await page.route("**/api/signup", (r) => r.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Injected failure"}' }))
  await fillToAccount(page)
  await page.getByRole("button", { name: "Submit Store Application" }).click()
  await expect(page.getByText("Injected failure")).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole("button", { name: "Submit Store Application" })).toBeEnabled()
})

test("signup recovers from a network failure", async ({ page }) => {
  await page.route("**/api/signup", (r) => r.abort("failed"))
  await fillToAccount(page)
  await page.getByRole("button", { name: "Submit Store Application" }).click()
  await expect(page.getByText(/Connection error/)).toBeVisible({ timeout: 20_000 })
})
