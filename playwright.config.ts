import { defineConfig, devices } from "@playwright/test"

export default defineConfig({
  testDir: "./tests",
  timeout: 35000,           // per-test timeout
  globalTimeout: 600000,    // 10 min for full suite
  globalSetup: "./tests/global-setup.ts",

  fullyParallel: false,     // tests within a file run sequentially (shared auth state)
  workers: 3,               // 3 spec files in parallel

  retries: 1,               // retry flaky tests once

  use: {
    baseURL: "https://app.creaivelabs.com",
    headless: true,
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    trace: "retain-on-failure",
    storageState: "tests/.auth/admin.json",
    actionTimeout: 10000,
    navigationTimeout: 25000,
  },

  reporter: [
    ["list"],
    ["html", { open: "never", outputFolder: "playwright-report" }],
    ["json", { outputFile: "playwright-results.json" }],
  ],

  projects: [
    // Unauthenticated — public pages only
    {
      name: "public",
      testMatch: "01_public_pages.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        storageState: { cookies: [], origins: [] },
      },
    },
    // All authenticated tests
    {
      name: "authenticated",
      testMatch: [
        "00_health_all_routes.spec.ts",
        "02_nav_click_all_dashboards.spec.ts",
        "03_foodtruck_flows.spec.ts",
        "04_other_flows.spec.ts",
        "05_key_dashboard_flows.spec.ts",
        "auth.spec.ts",
      ],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "tests/.auth/admin.json",
      },
    },
  ],
})
