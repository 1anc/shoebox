import { expect, test } from "@playwright/test";
import { signInPath } from "./test-user";

/**
 * Signing in opens the page that was asked for, with its address (Issue
 * #103), on a real preview: a signed-out visit to the Library with the
 * Favorites filter goes to sign-in, and the sign-in link comes back to it.
 */
test("signing in returns to the page that was asked for", async ({ page }) => {
  await page.goto("/?favorite=1");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto(await signInPath());
  await expect(page).toHaveURL(/\/\?favorite=1$/, { timeout: 20_000 });
  await expect(
    page.getByRole("toolbar", { name: "Filters" }).getByRole("button", {
      name: "Remove filter Favorites",
    }),
  ).toBeVisible();
});
