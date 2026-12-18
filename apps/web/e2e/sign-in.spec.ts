import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The browser tests run without Supabase, so sending a link explains that
// sign-in isn't set up instead of emailing anyone.

test("the sign-in screen asks for an email and explains problems in plain words", async ({
  page,
}) => {
  await page.goto("/sign-in");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email").fill("owner@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "isn't set up" })).toBeVisible();
});

test("the sign-in screen passes the accessibility scan", async ({ page }) => {
  await page.goto("/sign-in");
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});
