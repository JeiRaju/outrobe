/**
 * Browser tests. Each worker starts its own copy of the app: see tests/browser/helpers.js.
 *
 *   npx playwright test                     Chromium, Firefox and WebKit (the engine of Safari)
 *   npx playwright test --project=edge      the Edge that is already on a Windows computer
 */
import { defineConfig, devices } from "@playwright/test";

const size = { viewport: { width: 1440, height: 900 } };

export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], ...size } },
    { name: "firefox", use: { ...devices["Desktop Firefox"], ...size } },
    { name: "webkit", use: { ...devices["Desktop Safari"], ...size } },
    { name: "edge", use: { ...devices["Desktop Edge"], ...size, channel: "msedge" } },
  ],
});
