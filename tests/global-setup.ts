import { chromium } from "@playwright/test"

export default async function globalSetup() {
  const browser = await chromium.launch()
  const page = await browser.newPage()

  await page.goto("https://app.creaivelabs.com/login")
  await page.fill('input[type="email"]', process.env.TEST_EMAIL ?? "admin@example.com")
  await page.fill('input[type="password"]', process.env.TEST_PASSWORD ?? "Varun@12")
  await page.click('button[type="submit"]')
  await page.waitForURL(/\/dashboard/, { timeout: 15000 })

  // Save auth state (localStorage + cookies) to disk
  await page.context().storageState({ path: "tests/.auth/admin.json" })
  await browser.close()
}
