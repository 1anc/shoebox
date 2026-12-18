import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Browser tests run without Supabase, so Connect explains that it isn't set
// up. The hand-over itself is tested with the extension (apps/extension).

test("the connect page explains when connecting isn't set up", async ({ page }) => {
  await page.goto("/extension/connect");
  await expect(page.getByRole("heading", { name: "Connect the Vivaldi extension" })).toBeVisible();
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /isn't set up/ })).toBeVisible();
});

test("the connect page passes the accessibility scan", async ({ page }) => {
  await page.goto("/extension/connect");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations).toEqual([]);
});

test("the extension's calls are refused without its sign-in", async ({ request }) => {
  const response = await request.get("/api/extension/links");
  // 503 here because the browser tests have no Supabase; 401 when they do.
  expect([401, 503]).toContain(response.status());
});
