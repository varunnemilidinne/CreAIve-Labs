import { chromium } from "@playwright/test"

// Credentials come only from the environment (GitHub secrets in CI). Never hard-code a login here.
function requireEnv(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`${name} is not set`)
  return v
}

export default async function globalSetup() {
  const browser = await chromium.launch()
  const page = await browser.newPage()

  await page.goto("https://app.creaivelabs.com/login")
  await page.fill('input[type="email"]', requireEnv("TEST_EMAIL"))
  await page.fill('input[type="password"]', requireEnv("TEST_PASSWORD"))
  await page.click('button[type="submit"]')
  await page.waitForURL(/\/dashboard/, { timeout: 15000 })

  // Save auth state (localStorage + cookies) to disk
  await page.context().storageState({ path: "tests/.auth/admin.json" })
  await browser.close()
}
