import { join } from "node:path";
import { expect, test, type Page } from "./diagnostics";
import {
  RELOAD_RETRY_MS,
  resetTestUser,
  seedBookmarks,
  seedCategories,
  signInPath,
} from "./test-user";

/**
 * The Trash screen on a real preview (spec 4.5), against the staging
 * database: a bookmark and a category with a subcategory in Trash, Restore,
 * Delete forever after its Undo notice, and Empty Trash, which keeps what
 * another tab moves to Trash meanwhile (Issue 175).
 */

const FOOD = "00000000-0000-4000-8000-00000000f101";
const BREAD = "00000000-0000-4000-8000-00000000f102";

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

test("Trash works on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  await seedCategories(owner, [
    { id: FOOD, name: "Check Food", parent_id: null },
    { id: BREAD, name: "Check Bread", parent_id: FOOD },
  ]);
  await seedBookmarks(owner, [
    {
      id: "00000000-0000-4000-8000-0000000b0101",
      title: "Check old article",
      url: "https://example.com/check-old",
    },
    {
      id: "00000000-0000-4000-8000-0000000b0102",
      title: "Check other article",
      url: "https://example.com/check-other",
    },
    {
      id: "00000000-0000-4000-8000-0000000b0103",
      title: "Check late article",
      url: "https://example.com/check-late",
    },
  ]);
  await page.goto(await signInPath());
  const nav = page.getByRole("navigation", { name: "Main" });
  const list = page.getByRole("list", { name: "Bookmarks" });
  const inTrash = page.getByRole("list", { name: "In Trash" });
  const notice = page.getByRole("status");
  const side = (name: string) => nav.getByRole("link", { name: new RegExp(`^${name}`) });
  // Trash opens from the Library's ⋯ menu, which shows its count (the owner, 2026-12-19).
  const trashItem = page.getByRole("menuitem", { name: /Trash/ });
  const libraryMenu = () => page.getByRole("button", { name: "More for the Library" }).click();

  await test.step("put a bookmark and a category (with its subcategory) in Trash", async () => {
    await list.getByRole("button", { name: /Check old article/ }).click();
    await page
      .getByRole("region", { name: "Bookmark" })
      .getByRole("button", { name: "More" })
      .click();
    await page.getByRole("menuitem", { name: "Move to Trash" }).click();
    await expect(notice).toContainText("Moved to Trash");
    await side("Check Food").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
    await page.getByRole("button", { name: "Move to Trash" }).click();
    await expect(notice).toContainText("“Check Food” moved to Trash");
    await libraryMenu();
    await expect(trashItem).toContainText("2");
  });

  await test.step("Trash lists both, newest first", async () => {
    await trashItem.click();
    await expect(page.getByRole("heading", { level: 1, name: "Trash" })).toBeVisible();
    await expect(page.getByText("2 items, newest first")).toBeVisible();
    await expect(inTrash.getByRole("listitem").first()).toContainText("Check Food");
    await expect(inTrash).toContainText("Category and 1 subcategory");
    await expect(inTrash).toContainText("Check old article");
    await shot(page, "trash");
  });

  await test.step("Restore brings the category back with its subcategory", async () => {
    await inTrash
      .getByRole("listitem")
      .filter({ hasText: "Check Food" })
      .getByRole("button", { name: "Restore" })
      .click();
    await expect(notice).toContainText("Restored “Check Food” and its subcategories");
    await expect(side("Check Food")).toBeVisible();
    await expect(page.getByText("1 item, newest first")).toBeVisible();
  });

  await test.step("Delete forever happens once its Undo notice has gone", async () => {
    await inTrash.getByRole("button", { name: /More for Check old article/ }).click();
    await page.getByRole("menuitem", { name: "Delete forever" }).click();
    await expect(notice).toContainText("Deleted forever");
    await expect(page.getByText("Trash is empty")).toBeVisible();
    // The notice stays 15 seconds; move the pointer away so it doesn't wait.
    await page.mouse.move(0, 0);
    await expect(notice).not.toContainText("Deleted forever", { timeout: 25_000 });
    await expect(async () => {
      await page.reload();
      await expect(page.getByText("Trash is empty")).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: RELOAD_RETRY_MS });
  });

  await test.step("Empty Trash asks once, offers Undo, then removes everything", async () => {
    await side("Library").click();
    await list.getByRole("button", { name: /Check other article/ }).click();
    await page
      .getByRole("region", { name: "Bookmark" })
      .getByRole("button", { name: "More" })
      .click();
    await page.getByRole("menuitem", { name: "Move to Trash" }).click();
    await libraryMenu();
    await trashItem.click();
    await page.getByRole("button", { name: "Empty Trash" }).click();
    const dialog = page.getByRole("dialog", { name: "Delete 1 item forever?" });
    await shot(page, "empty-trash-dialog");
    await dialog.getByRole("button", { name: "Empty Trash" }).click();
    await expect(page.getByText("Trash is empty")).toBeVisible();
    // Undo brings it back.
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("1 item, newest first")).toBeVisible();
    // Again, and let the notice run out (pointer away so it doesn't wait).
    await page.getByRole("button", { name: "Empty Trash" }).click();
    await dialog.getByRole("button", { name: "Empty Trash" }).click();
    await expect(notice).toContainText("Trash emptied");
    await page.mouse.move(0, 0);
    // Meanwhile another tab moves something to Trash. It must survive.
    const other = await page.context().newPage();
    await other.goto("/");
    await other
      .getByRole("list", { name: "Bookmarks" })
      .getByRole("button", { name: /Check late article/ })
      .click();
    await other
      .getByRole("region", { name: "Bookmark" })
      .getByRole("button", { name: "More" })
      .click();
    await other.getByRole("menuitem", { name: "Move to Trash" }).click();
    await expect(other.getByRole("status")).toContainText("Moved to Trash");
    // In Trash for certain, and before Empty Trash has been sent.
    await expect(async () => {
      await other.goto("/trash");
      await expect(other.getByText("2 items, newest first")).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: 10_000 });
    await other.close();
    await expect(notice).toContainText("Trash emptied");
    await expect(notice).not.toContainText("Trash emptied", { timeout: 25_000 });
    await expect(async () => {
      await page.reload();
      await expect(page.getByText("1 item, newest first")).toBeVisible({ timeout: 2000 });
    }).toPass({ timeout: RELOAD_RETRY_MS });
    await expect(inTrash).toContainText("Check late article");
    await expect(inTrash).not.toContainText("Check other article");
    // Issue 113: note what the menu says after moving within the app.
    await side("Library").click();
    await libraryMenu();
    console.log(`Trash count after Empty Trash, in-app: ${await trashItem.textContent()}`);
    await page.keyboard.press("Escape");
    // The reload above can land while the delete is still being saved: the
    // page may already read "1 item" while the frame's count was read just
    // before (Issue 113). A fresh Library load must show 1.
    await expect(async () => {
      await page.goto("/");
      await libraryMenu();
      await expect(trashItem).toContainText("1", { timeout: 2000 });
    }).toPass({ timeout: RELOAD_RETRY_MS });
  });
});
