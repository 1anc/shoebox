import { join } from "node:path";
import { expect, test } from "./diagnostics";
import { readRows, resetTestUser, seedCategories, seedRows, signInPath } from "./test-user";

/**
 * New categories the AI suggests, in the Details tab's picker (spec 2.1,
 * 4.4), against the real database: taken back leaves nothing behind but a
 * waiting suggestion, and added approves it. Seeded straight into staging, so
 * this doesn't depend on the AI answering.
 */

const FOOD = "00000000-0000-4000-8000-00000000b001";
const BOOKMARK = "00000000-0000-4000-8000-00000000b101";
const IDEA = "00000000-0000-4000-8000-00000000b201";
const OTHER_IDEA = "00000000-0000-4000-8000-00000000b202";

test("the picker adds a suggested new category", async ({ page }) => {
  const owner = await resetTestUser();
  await seedCategories(owner, [{ id: FOOD, name: "Check Food", parent_id: null, icon: "star" }]);
  await seedRows(owner, "bookmarks", [
    {
      id: BOOKMARK,
      url: "https://example.com/lamination",
      normalized_url: "example.com/lamination",
      title: "Check lamination, step by step",
      saved_via: "web",
      processing_state: "done",
    },
  ]);
  await seedRows(owner, "ai_suggestions", [
    {
      id: IDEA,
      kind: "category",
      bookmark_id: BOOKMARK,
      proposed_name: "Check Croissants",
      proposed_parent_id: FOOD,
      confidence: 0.9,
      reason: "Check reason",
      model: "preview-check",
    },
    {
      id: OTHER_IDEA,
      kind: "category",
      bookmark_id: BOOKMARK,
      proposed_name: "Check Pastry",
      proposed_parent_id: null,
      confidence: 0.8,
      reason: "Check reason",
      model: "preview-check",
    },
  ]);
  await page.goto(await signInPath());
  await page.getByRole("button", { name: /Check lamination/ }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("tab", { name: /Details/ }).click();
  const picker = page.getByRole("dialog", { name: "Categories" });
  const idea = picker.getByRole("button", { name: /Add new category Check Croissants/ });
  const made = picker.getByRole("button", { name: "Check Food › Check Croissants" });
  const live = async () =>
    (await readRows(owner, "categories")).filter(
      (c) => c.name === "Check Croissants" && !c.deleted_at,
    );
  const status = async () =>
    (await readRows(owner, "ai_suggestions")).find((s) => s.id === IDEA)?.status;

  await test.step("taken back before closing, the category goes and the suggestion waits", async () => {
    await panel.getByRole("button", { name: "Add a category" }).click();
    await expect(idea).toBeVisible({ timeout: 10_000 });
    await page.screenshot({
      path: join(import.meta.dirname, "results/screens", "category-ideas.png"),
    });
    await idea.click();
    await expect.poll(async () => (await live()).length, { timeout: 15_000 }).toBe(1);
    await made.click();
    await picker.getByRole("button", { name: "Done" }).click();
    await expect.poll(async () => (await live()).length, { timeout: 15_000 }).toBe(0);
    expect(await status()).toBe("pending");
  });

  await test.step("added, the bookmark is in it and the suggestion is approved", async () => {
    await panel.getByRole("button", { name: "Add a category" }).click();
    await idea.click({ timeout: 10_000 });
    await picker.getByRole("button", { name: "Done" }).click();
    await expect.poll(status, { timeout: 15_000 }).toBe("approved");
    const [category, ...more] = await live();
    expect(more).toEqual([]);
    expect(category).toMatchObject({ parent_id: FOOD });
    expect(await readRows(owner, "bookmark_categories")).toContainEqual(
      expect.objectContaining({
        bookmark_id: BOOKMARK,
        category_id: category!.id,
        added_by: "ai",
        deleted_at: null,
      }),
    );
    await expect(panel.getByText("Check Croissants")).toBeVisible();
  });

  await test.step("× skips it for good", async () => {
    await panel.getByRole("button", { name: "Change" }).click();
    await picker.getByRole("button", { name: /Skip new category Check Pastry/ }).click();
    await expect
      .poll(
        async () =>
          (await readRows(owner, "ai_suggestions")).find((s) => s.id === OTHER_IDEA)?.status,
        { timeout: 15_000 },
      )
      .toBe("rejected");
  });
});
