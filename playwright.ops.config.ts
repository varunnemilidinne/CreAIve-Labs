import { defineConfig, devices } from "@playwright/test"

// Daily production checks for /dashboard/ops: user journeys, accessibility
// and fault handling. Read-only against live sites (API calls that would
// write are intercepted in the tests).
export default defineConfig({
  testDir: "./tests/ops",
  timeout: 60_000,
  retries: 1,
  workers: 2,
  globalTimeout: 15 * 60_000,
  reporter: [["json", { outputFile: "ops-playwright.json" }], ["list"]],
  use: { ...devices["Desktop Chrome"], trace: "off", channel: process.env.PW_CHANNEL || undefined },
})
