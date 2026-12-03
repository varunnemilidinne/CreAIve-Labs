import { defineConfig } from "@playwright/test"

export default defineConfig({
  testDir: ".",
  testMatch: /.*\.chat\.spec\.ts/,
  timeout: 60_000,
  retries: 1,
  reporter: [["list"], ["html", { open: "never", outputFolder: "../../playwright-report" }]],
  use: { baseURL: process.env.CHAT_API_URL || "http://localhost:8080" },
})
