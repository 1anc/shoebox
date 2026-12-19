import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { readRows, resetTestUser, seedCategories, seedRows, signInPath } from "./test-user";

/**
 * Review on a real preview (spec 4.4): approving a "+ new" suggestion creates
 * the category and files the bookmark (CAT-2), Undo takes it back, and
 * skipping changes nothing (CAT-1). The suggestions are seeded straight into
 * staging, so this doesn't depend on the AI answering.
 */

const FOOD = "00000000-0000-4000-8000-00000000a001";
const BOOKMARK = "00000000-0000-4000-8000-00000000a101";
const NEW_ONE = "00000000-0000-4000-8000-00000000a201";
const EXISTING = "00000000-0000-4000-8000-00000000a202";
const ICON = "00000000-0000-4000-8000-00000000a203";

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

test("Review approves, undoes and skips on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  // With an icon already, so the real icon job skips it and can't race this check.
  await seedCategories(owner, [{ id: FOOD, name: "Check Food", parent_id: null, icon: "star" }]);
  await seedRows(owner, "bookmarks", [
    {
      id: BOOKMARK,
      url: "https://example.com/rye",
      normalized_url: "example.com/rye",
      title: "Check rye sourdough",
      saved_via: "web",
      processing_state: "done",
    },
  ]);
  await seedRows(owner, "ai_suggestions", [
    {
      id: NEW_ONE,
      kind: "category",
      bookmark_id: BOOKMARK,
      proposed_name: "Check Sourdough",
      proposed_parent_id: FOOD,
      confidence: 0.9,
      reason: "Check reason: sourdough",
      model: "preview-check",
    },
    {
      id: EXISTING,
      kind: "category",
      bookmark_id: BOOKMARK,
      target_category_id: FOOD,
      confidence: 0.8,
      reason: "Check reason: food",
      model: "preview-check",
    },
    {
      id: ICON,
      kind: "icon",
      category_id: FOOD,
      value: "utensils",
      confidence: 1,
      reason: "Check reason: cooking",
      model: "preview-check",
    },
  ]);
  await page.goto(await signInPath());
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: /Review/ }).click();
  const list = page.getByRole("list", { name: "Suggestions" });
  await expect(list).toContainText("Check rye sourdough");
  await expect(list).toContainText("Check reason: sourdough");
  await shot(page, "review-before");

  await test.step("approve “+ new” creates the category and files the bookmark (CAT-2)", async () => {
    await list.getByRole("button", { name: "Approve + new: Check Sourdough" }).click();
    const notice = page.getByRole("status").filter({ hasText: "Created “Check Sourdough”" });
    await expect(notice).toBeVisible();
    // The new category sits inside Check Food, so its branch opens first.
    await nav.getByRole("button", { name: "Expand Check Food" }).click({ timeout: 10_000 });
    await expect(nav.getByRole("link", { name: /Check Sourdough/ })).toBeVisible();
    const made = (await readRows(owner, "categories")).find((c) => c.name === "Check Sourdough");
    expect(made).toMatchObject({ origin: "ai", parent_id: FOOD, deleted_at: null });
    const links = await readRows(owner, "bookmark_categories");
    expect(links).toContainEqual(
      expect.objectContaining({
        bookmark_id: BOOKMARK,
        category_id: made!.id,
        added_by: "ai",
        deleted_at: null,
      }),
    );
    await shot(page, "review-approved");

    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(
      list.getByRole("button", { name: "Approve + new: Check Sourdough" }),
    ).toBeVisible();
    await expect
      .poll(
        async () =>
          (await readRows(owner, "bookmark_categories")).filter((l) => !l.deleted_at).length,
      )
      .toBe(0);
  });

  await test.step("skip changes nothing (CAT-1)", async () => {
    await list.getByRole("button", { name: "Skip Check Food" }).click();
    await expect
      .poll(
        async () =>
          (await readRows(owner, "ai_suggestions")).find((s) => s.id === EXISTING)?.status,
      )
      .toBe("rejected");
    expect((await readRows(owner, "bookmark_categories")).filter((l) => !l.deleted_at)).toEqual([]);
    await shot(page, "review-skipped");
  });

  await test.step("approve an AI icon (spec 4.2), then Undo", async () => {
    await page.getByRole("radio", { name: /Icons/ }).click();
    const icons = page.getByRole("list", { name: "Icon suggestions" });
    await icons.getByRole("button", { name: "Approve icon for Check Food" }).click();
    await expect
      .poll(async () => (await readRows(owner, "categories")).find((c) => c.id === FOOD)?.icon)
      .toBe("utensils");
    await expect(
      nav.getByRole("link", { name: /Check Food/ }).locator("svg.lucide-utensils"),
    ).toBeVisible();
    await shot(page, "review-icon-approved");
    const notice = page.getByRole("status").filter({ hasText: "Icon set for “Check Food”" });
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect
      .poll(async () => (await readRows(owner, "categories")).find((c) => c.id === FOOD)?.icon)
      .toBe("star");
  });
});
