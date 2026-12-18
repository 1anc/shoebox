import { defineConfig, devices } from "@playwright/test";

/** Browser tests: run with `pnpm test:e2e` after `pnpm build`. */
export default defineConfig({
  testDir: "e2e",
  reporter: process.env.CI ? "github" : "list",
  use: { baseURL: "http://localhost:3100", trace: "off" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "pnpm start -p 3100",
    url: "http://localhost:3100",
    // Made-up bookmarks for the tests (app/library/test-library.ts).
    env: { SHOEBOX_TEST_LIBRARY: "1" },
    reuseExistingServer: !process.env.CI,
  },
});
