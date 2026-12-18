import { join } from "node:path";
import { expect, test } from "@playwright/test";

/**
 * Quick sign-in on a real preview (spec 10, Issue #119): the button signs in
 * to the staging database with no email and opens the library. It signs in as
 * the preview email set in Vercel (the owner's staging account), so this check only
 * looks: it saves and changes nothing, and takes its screenshot before signing in.
 */
test("quick sign-in on the preview opens the library", async ({ page }) => {
  await page.goto("/sign-in");
  const quick = page.getByRole("button", { name: "Quick sign-in (preview only)" });
  await expect(quick).toBeVisible();
  await page.screenshot({
    path: join(import.meta.dirname, "results/screens", "quick-sign-in.png"),
  });
  await quick.click();
  await expect(page).not.toHaveURL(/\/sign-in/, { timeout: 20_000 });
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});
