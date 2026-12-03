import { defineConfig, devices } from "@playwright/test"

// Browser verification of generated business configurations
// (.github/workflows/ai-browser-verify.yml). One run = one workflow run id.
export default defineConfig({
  testDir: "./tests/ai",
  timeout: 10 * 60_000,
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  // Every action fails fast instead of waiting for the whole test timeout.
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure", channel: process.env.PW_CHANNEL || undefined, actionTimeout: 15_000, navigationTimeout: 45_000 },
})
