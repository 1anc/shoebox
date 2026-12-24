import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { readRows, resetTestUser, seedBookmarks, seedCategories, signInPath } from "./test-user";

/**
 * Select many on a real preview (spec 4.5), against the staging database:
 * Add to category, Add tag, Favorites, Archive and Move to Trash
 * for several bookmarks at once, each with Undo.
 */

const COOKING = "00000000-0000-4000-8000-00000000f201";

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

test("Select many works on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  await seedCategories(owner, [{ id: COOKING, name: "Check Cooking", parent_id: null }]);
  await seedBookmarks(owner, [
    {
      id: "00000000-0000-4000-8000-0000000b0301",
      title: "Check soup one",
      url: "https://example.com/check-soup-1",
      saved_at: "2026-12-14T10:00:00Z",
    },
    {
      id: "00000000-0000-4000-8000-0000000b0302",
      title: "Check soup two",
      url: "https://example.com/check-soup-2",
      saved_at: "2026-12-13T10:00:00Z",
    },
    {
      id: "00000000-0000-4000-8000-0000000b0303",
      title: "Check soup three",
      url: "https://example.com/check-soup-3",
      saved_at: "2026-12-12T10:00:00Z",
    },
  ]);
  await page.goto(await signInPath());
  const nav = page.getByRole("navigation", { name: "Main" });
  const list = page.getByRole("list", { name: "Bookmarks" });
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  // The Undo notice (the Saved copy tab has its own hidden status line).
  const notice = page.getByRole("status").and(page.locator("[aria-live]"));
  const row = (title: string) => list.getByRole("button", { name: new RegExp(title) });
  const side = (name: string) => nav.getByRole("link", { name: new RegExp(`^${name}`) });

  // Leaving a place ends a selection, so wait until the Library has arrived
  // before starting one (else the bar vanishes when the address catches up).
  async function backToLibrary() {
    await side("Library").click();
    await expect(list.getByRole("listitem")).toHaveCount(3);
  }

  async function selectTwo() {
    await page.getByRole("button", { name: "More for the Library" }).click();
    await page.getByRole("menuitem", { name: "Select many" }).click();
    await row("Check soup one").click();
    // Shift-click selects the range: one and two.
    await row("Check soup two").click({ modifiers: ["Shift"] });
    await expect(bar).toContainText("2 selected");
  }

  await test.step("add two bookmarks to a category with the picker, Undo, then again", async () => {
    await selectTwo();
    await shot(page, "selection-bar");
    await bar.getByRole("button", { name: "Add to category" }).click();
    const dialog = page.getByRole("dialog", { name: "Add to category" });
    await dialog
      .getByRole("button", { name: /Check Cooking/ })
      .first()
      .click();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(notice).toContainText("Added 2 bookmarks to “Check Cooking”");
    await expect(side("Check Cooking")).toContainText("2");
    // The selection stays for the next action.
    await expect(bar).toContainText("2 selected");
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(side("Check Cooking")).toContainText("0");
    // Again: the picker lists the category it just used first.
    await bar.getByRole("button", { name: "Add to category" }).click();
    await dialog
      .getByRole("button", { name: /Check Cooking/ })
      .first()
      .click();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(side("Check Cooking")).toContainText("2");
    await bar.getByRole("button", { name: "Stop selecting" }).click();
    await side("Check Cooking").click();
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await backToLibrary();
  });

  await test.step("tag two bookmarks", async () => {
    await selectTwo();
    await bar.getByRole("button", { name: "More for the selected bookmarks" }).click();
    await page.getByRole("menuitem", { name: "Add tag" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a tag" });
    await dialog.getByRole("textbox", { name: "Tag" }).fill("check-batch");
    await dialog.getByRole("textbox", { name: "Tag" }).press("Enter");
    await expect(notice).toContainText("Tagged 2 bookmarks #check-batch");
    await expect(bar).toContainText("2 selected");
    await bar.getByRole("button", { name: "Stop selecting" }).click();
    await row("Check soup two").click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Show everything tagged check-batch" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(2);
    await backToLibrary();
  });

  await test.step("add two to Favorites, with Undo", async () => {
    await selectTwo();
    await bar.getByRole("button", { name: "Favorite", exact: true }).click();
    await expect(notice).toContainText("Added 2 bookmarks to Favorites");
    const starred = async () =>
      (await readRows(owner, "bookmarks")).filter(
        (b) => /^Check soup (one|two)/.test(String(b.title)) && b.is_favorite === true,
      ).length;
    await expect.poll(starred, { timeout: 15_000 }).toBe(2);
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect.poll(starred, { timeout: 15_000 }).toBe(0);
    await bar.getByRole("button", { name: "Stop selecting" }).click();
  });

  await test.step("archive two, with Undo", async () => {
    await selectTwo();
    await bar.getByRole("button", { name: "Archive" }).click();
    await expect(notice).toContainText("Archived 2 bookmarks");
    await expect(list.getByRole("listitem")).toHaveCount(1);
    // The screen changes at once; the database follows behind it.
    const status = async (want: string) =>
      (await readRows(owner, "bookmarks")).filter(
        (b) => /^Check soup (one|two)/.test(String(b.title)) && b.status === want,
      ).length;
    await expect.poll(() => status("archived"), { timeout: 15_000 }).toBe(2);
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await expect.poll(() => status("active"), { timeout: 15_000 }).toBe(2);
  });

  await test.step("move two to Trash, with Undo", async () => {
    await selectTwo();
    await bar.getByRole("button", { name: "More for the selected bookmarks" }).click();
    await page.getByRole("menuitem", { name: "Move to Trash" }).click();
    await expect(notice).toContainText("Moved 2 bookmarks to Trash");
    await expect(list.getByRole("listitem")).toHaveCount(1);
    const trashed = async () =>
      (await readRows(owner, "bookmarks")).filter(
        (b) => /^Check soup (one|two)/.test(String(b.title)) && b.deleted_at !== null,
      ).length;
    await expect.poll(trashed, { timeout: 15_000 }).toBe(2);
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(list.getByRole("listitem")).toHaveCount(3);
    await expect.poll(trashed, { timeout: 15_000 }).toBe(0);
  });
});
