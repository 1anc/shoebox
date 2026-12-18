import { defineConfig } from "@playwright/test";

/** Browser tests of the built extension (run `pnpm build` first). */
export default defineConfig({
  testDir: "e2e",
  timeout: 30_000,
  workers: 1,
  reporter: process.env.CI ? "github" : "list",
});
