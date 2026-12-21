import { defineConfig, devices } from "@playwright/test";
import { onVercel } from "./test-user";

/**
 * The preview check: real-browser tests against the app with the staging
 * database, on GitHub's machine or (only when needed) a Vercel preview, run by .github/workflows/preview-check.yml. Not part of
 * `pnpm test:e2e`, which runs against a local build without a database.
 */
const bypass = onVercel() ? (process.env.VERCEL_BYPASS_SECRET ?? "") : "";

export default defineConfig({
  testDir: ".",
  globalSetup: "./global-setup.ts",
  testMatch: "*.check.ts",
  timeout: 180_000,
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
