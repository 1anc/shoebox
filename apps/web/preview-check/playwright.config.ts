import { defineConfig, devices } from "@playwright/test";
import { onVercel } from "./test-user";

/**
 * The preview check: real-browser tests against the app with a temporary
 * database or staging (database.ts), on GitHub's machine or (only when needed)
 * a Vercel preview, run by .github/workflows/preview-check.yml. Not part of
 * `pnpm test:e2e`, which runs against a local build without a database.
 */
const bypass = onVercel() ? (process.env.VERCEL_BYPASS_SECRET ?? "") : "";

export default defineConfig({
  testDir: ".",
  globalSetup: "./global-setup.ts",
  globalTeardown: "./global-teardown.ts",
  testMatch: "*.check.ts",
  timeout: 180_000,
  // With staging, the app on GitHub's machine (US) is far from its database
  // (Frankfurt), so every server answer takes about 2.5 times as long as on
  // Vercel next to it: Archive's server answer went from about 1 s to 2.6 s.
  // So waits for the server get 15 s instead of Playwright's 5 s. The checks
  // that something shows at once still measure that on their own (< 500 ms).
  expect: { timeout: onVercel() ? 5_000 : 15_000 },
  workers: 1,
  reporter: [["list"], ["json", { outputFile: "results/report.json" }]],
  outputDir: "results/output",
  use: {
    baseURL: process.env.PREVIEW_URL,
    trace: "off",
    // A failing check leaves a picture of the screen, attached to the run's pre-release.
    screenshot: "only-on-failure",
    // Gets the test browser past Vercel's login wall for previews.
    extraHTTPHeaders: bypass
      ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" }
      : {},
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
});
