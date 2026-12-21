import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { resetTestUser, signInPath } from "./test-user";

/**
 * The Reader tab on a real preview (spec 6.1, VIEW-2, Issue #106): a saved
 * article is read in the background, stored in R2 and shown as clean text.
 * Needs the preview's R2 settings (R2_FILES_*), like snapshots.
 */

const ARTICLE = "https://en.wikipedia.org/wiki/Sourdough";
const READ_WAIT = 90_000;

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

test("Reader shows a saved article on the preview", async ({ page }) => {
  await resetTestUser();
  await page.goto(await signInPath());

  await test.step("save an article", async () => {
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("button", { name: "New" })
      .click();
    const dialog = page.getByRole("dialog", { name: "New" });
    await dialog.getByRole("textbox", { name: "Link or note" }).fill(ARTICLE);
    await dialog.getByRole("button", { name: "Save" }).click();
    // The box turns into the save sheet (spec 2.1); Done closes it.
    await dialog.getByRole("button", { name: "Done" }).click({ timeout: 15_000 });
    await expect(dialog).toBeHidden();
    const row = page.getByRole("list", { name: "Bookmarks" }).getByRole("listitem").first();
    await expect(row).toContainText(/Sourdough/, { timeout: 60_000 });
    await row.getByRole("button").first().click();
  });

  await test.step("Reader shows the article's text without the site's menus", async () => {
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: "Reader" }).click();
    const article = panel.getByRole("article");
    await expect(article).toContainText(/fermentation/i, { timeout: READ_WAIT });
    await expect(article).not.toContainText("Jump to content");
    await expect(article).toContainText(/min read/);
    await shot(page, "reader-medium");
  });

  await test.step("Aa makes the text larger", async () => {
    await page.getByRole("button", { name: "Text size" }).click();
    await page.getByRole("radio", { name: "Large" }).click();
    await expect(page.getByRole("article")).toHaveClass(/type-reader-l/);
    await page.keyboard.press("Escape");
    await shot(page, "reader-large");
  });
});
