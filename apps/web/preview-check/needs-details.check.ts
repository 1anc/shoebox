import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { admin, resetTestUser, signInPath } from "./test-user";

/**
 * "Needs details" and Retry now on a real preview (spec 2.3, DET-1): a
 * bookmark whose quick retries failed shows the label and the banner, and
 * Retry now fetches the details while the owner watches.
 */

const LINK = "https://en.wikipedia.org/wiki/Rye_bread";

test("Retry now fetches the details of a bookmark that needs them", async ({ page }) => {
  const ownerId = await resetTestUser();
  // Written straight into staging, as the worker leaves it after the quick retries.
  const { error } = await admin().from("bookmarks").insert({
    owner_id: ownerId,
    url: LINK,
    // As a real save leaves it: the site comes from the address at once.
    site_name: "en.wikipedia.org",
    saved_via: "web",
    processing_state: "needs_details",
  });
  expect(error?.message ?? null).toBeNull();

  await page.goto(await signInPath());
  const row = page.getByRole("list", { name: "Bookmarks" }).getByRole("listitem").first();
  await expect(row).toContainText("Needs details");
  await row.getByRole("button").first().click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("tab", { name: /Details/ }).click();
  const banner = panel.getByRole("status").filter({ hasText: "couldn’t read this page yet" });
  await expect(banner).toBeVisible();
  await page.screenshot({
    path: join(import.meta.dirname, "results/screens", "desktop-needs-details.png"),
  });
  await banner.getByRole("button", { name: "Retry now" }).click();

  await expect(row).toContainText("Rye bread", { timeout: 60_000 });
  await expect(row).not.toContainText("Needs details");
  await expect(banner).toBeHidden();
});
