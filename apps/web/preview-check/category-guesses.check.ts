import { join } from "node:path";
import { expect, test } from "./diagnostics";
import { admin, resetTestUser, seedBookmarks, seedCategories, signInPath } from "./test-user";

/**
 * The category picker's guesses against the staging database (spec 2.1,
 * Issue #137): a new page from a site is offered the category that site's
 * earlier bookmark went in, ahead of a bigger category.
 */

const LOAF = "00000000-0000-4000-8000-00000000f071";
const BIG = "00000000-0000-4000-8000-00000000f072";
const bookmark = (n: number) => `00000000-0000-4000-8000-00000000f08${n}`;

test("the picker guesses from the page on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  await seedCategories(owner, [
    { id: LOAF, name: "Check Loaf", parent_id: null },
    { id: BIG, name: "Check Big", parent_id: null },
  ]);
  await seedBookmarks(owner, [
    { id: bookmark(1), url: "https://www.loaf.example/first", title: "Check first loaf" },
    { id: bookmark(2), url: "https://loaf.example/second", title: "Check second loaf" },
    { id: bookmark(3), url: "https://big.example/1", title: "Check big one" },
    { id: bookmark(4), url: "https://big.example/2", title: "Check big two" },
  ]);
  // Big is bigger and was used last; Loaf was used once, long ago, for this site.
  const link = (n: number, category_id: string, added_at: string) => ({
    owner_id: owner,
    bookmark_id: bookmark(n),
    category_id,
    added_at,
  });
  const { error } = await admin()
    .from("bookmark_categories")
    .insert([
      link(1, LOAF, "2026-01-01T00:00:00Z"),
      link(3, BIG, "2026-06-01T00:00:00Z"),
      link(4, BIG, "2026-06-02T00:00:00Z"),
    ]);
  expect(error).toBeNull();

  await page.goto(await signInPath());
  const firstGuess = async (title: RegExp) => {
    await page.getByRole("button", { name: title }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    // The guesses are fetched as the Details tab opens, before the picker does.
    await page.waitForTimeout(2000);
    await panel.getByRole("button", { name: /^(Change|Add a category)$/ }).click();
    return page.getByRole("dialog", { name: "Categories" }).locator("button[aria-pressed]").first();
  };
  await expect(await firstGuess(/Check second loaf/)).toHaveText("Check Loaf");
  await page.screenshot({
    path: join(import.meta.dirname, "results/screens", "category-guesses.png"),
  });
});
