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
 * Managing categories on a real preview (spec 4.1): the right-click menu and
 * the ⋯ button against the staging database, including Move to Trash and Undo.
 * The browser tests (`pnpm test:e2e`) can't show what a real database does.
 */

const FOOD = "00000000-0000-4000-8000-00000000f001";
const BREAD = "00000000-0000-4000-8000-00000000f002";
const TECH = "00000000-0000-4000-8000-00000000f003";

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

test("managing categories works on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  await seedCategories(owner, [
    { id: FOOD, name: "Check Food", parent_id: null },
    { id: TECH, name: "Check Tech", parent_id: null },
    { id: BREAD, name: "Check Bread", parent_id: FOOD },
  ]);
  await page.goto(await signInPath());
  const nav = page.getByRole("navigation", { name: "Main" });
  const link = (name: string) => nav.getByRole("link", { name: new RegExp(name) });
  const notice = page.getByRole("status").filter({ hasText: "moved to Trash" });

  await test.step("pin from the right-click menu", async () => {
    await link("Check Tech").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Pin" }).click();
    await expect(nav.getByRole("list", { name: "Pinned categories" })).toContainText("Check Tech");
  });

  await test.step("rename", async () => {
    await link("Check Tech").first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    const dialog = page.getByRole("dialog", { name: "Rename category" });
    await dialog.getByRole("textbox", { name: "Name" }).fill("Check Gadgets");
    const started = Date.now();
    await dialog.getByRole("button", { name: "Rename" }).click();
    // Time what the owner sees: the new name in the sidebar. A CSS locator, because
    // the closing dialog keeps the rest of the page aria-hidden until its fade-out
    // ends, which a role locator would count as waiting time.
    await expect(
      page.locator('nav[aria-label="Main"] a', { hasText: "Check Gadgets" }).first(),
    ).toBeVisible();
    // Every action shows at once; the server confirms behind it (architecture pattern 14).
    const onScreen = Date.now() - started;
    await expect(dialog).toBeHidden();
    console.log(`Rename: on screen after ${onScreen} ms`);
    test
      .info()
      .annotations.push({ type: "timing", description: `Rename: on screen after ${onScreen} ms` });
    expect(onScreen, "the screen must change before the server answers").toBeLessThan(500);
    await expect(page.getByRole("status")).toContainText("Renamed to “Check Gadgets”");
    // The server kept it.
    await page.waitForTimeout(3000);
    await page.reload();
    await expect(link("Check Gadgets").first()).toBeVisible();
  });

  await test.step("change an icon (spec 4.2), and Undo", async () => {
    await link("Check Gadgets").first().click({ button: "right" });
    await page.getByRole("menuitem", { name: "Change icon…" }).click();
    const dialog = page.getByRole("dialog", { name: "Change icon" });
    await dialog.getByRole("textbox", { name: "Search icons" }).fill("bread");
    await dialog.getByRole("button", { name: "croissant" }).click();
    await dialog.getByRole("button", { name: "Use this icon" }).click();
    await expect(dialog).toBeHidden();
    await expect(link("Check Gadgets").first().locator("svg.lucide-croissant")).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Icon changed for “Check Gadgets”");
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    await expect(link("Check Gadgets").first().locator("svg.lucide-croissant")).toHaveCount(0);
  });

  await test.step("move a category to the top level", async () => {
    await nav.getByRole("button", { name: "Expand Check Food" }).click();
    await link("Check Bread").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to…" }).click();
    await page
      .getByRole("list", { name: "Places" })
      .getByRole("button", { name: "Top level" })
      .click();
    await expect(page.getByRole("status")).toContainText("Moved “Check Bread” to the top level");
    // Undo puts it back inside Check Food; then move it out again.
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    // Check Food is still open in the sidebar, so Check Bread shows inside it.
    await expect(nav.getByRole("button", { name: "Collapse Check Food" })).toBeVisible();
    await link("Check Bread").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to…" }).click();
    await page
      .getByRole("list", { name: "Places" })
      .getByRole("button", { name: "Top level" })
      .click();
    await expect(nav.getByRole("button", { name: "Expand Check Food" })).toHaveCount(0);
    await expect(nav.getByRole("button", { name: "Collapse Check Food" })).toHaveCount(0);
  });

  await test.step("Move to Trash from the sidebar shows Undo, and Undo brings it back", async () => {
    await link("Check Bread").click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
    await page.getByRole("button", { name: "Move to Trash" }).click();
    await expect(notice).toContainText("“Check Bread” moved to Trash");
    await shot(page, "desktop-undo-notice");
    await expect(link("Check Bread")).toHaveCount(0);
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(link("Check Bread")).toBeVisible();
  });

  await test.step("Move to Trash from an open category goes back to the Library, with Undo", async () => {
    await link("Check Food").click();
    await expect(page.getByRole("heading", { level: 1, name: "Check Food" })).toBeVisible();
    await page.getByRole("button", { name: "More for Check Food" }).click();
    await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
    await page.getByRole("button", { name: "Move to Trash" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
    await expect(notice).toContainText("“Check Food” moved to Trash");
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(link("Check Food")).toBeVisible();
  });

  await test.step("the Categories page: Show empty, sort and search", async () => {
    await nav.getByRole("link", { name: "3 Categories" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    // The check's categories hold no bookmarks, so only the pinned one shows
    // until Show empty is on.
    await expect(
      page.getByRole("main").getByRole("list", { name: "Pinned categories" }),
    ).toContainText("Check Gadgets");
    const tree = page.getByRole("list", { name: "All categories" });
    await expect(tree.getByRole("link")).toHaveCount(0);
    await page.getByRole("switch", { name: "Show empty" }).click();
    await expect(tree.getByRole("link")).toHaveText([/Check Bread/, /Check Food/, /Check Gadgets/]);
    // Recent reads when each category was last used from the database.
    await page.getByRole("radio", { name: "Recent" }).click();
    await expect(tree.getByRole("link")).toHaveCount(3);
    await shot(page, "desktop-categories-page");
    await page.getByRole("textbox", { name: "Find a category" }).fill("gadg");
    await page.getByRole("list", { name: "Found categories" }).getByRole("link").click();
    await expect(page.getByRole("heading", { level: 1, name: "Check Gadgets" })).toBeVisible();
  });
});

test("the category picker shows a change at once and saves it on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  await seedCategories(owner, [{ id: FOOD, name: "Check Food", parent_id: null }]);
  await seedBookmarks(owner, [
    {
      id: "00000000-0000-4000-8000-0000000c0101",
      title: "Check picker article",
      url: "https://example.com/check-picker",
    },
  ]);
  await page.goto(await signInPath());
  const nav = page.getByRole("navigation", { name: "Main" });
  const panel = page.getByRole("region", { name: "Bookmark" });
  const picker = page.getByRole("dialog", { name: "Categories" });

  await test.step("create a category in the picker and tick an existing one", async () => {
    await page
      .getByRole("list", { name: "Bookmarks" })
      .getByRole("button", { name: /Check picker article/ })
      .click();
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Add a category" }).click();
    const search = picker.getByPlaceholder("Search or create a category");
    await search.fill("Check Food");
    await picker.getByRole("button", { name: "Check Food" }).click();
    await search.fill("Check Pottery");
    const started = Date.now();
    await picker.getByRole("button", { name: /Create “Check Pottery”/ }).click();
    await expect(picker.getByRole("status")).toContainText("Created “Check Pottery”");
    // Every action shows at once; the server confirms behind it (architecture pattern 14).
    const onScreen = Date.now() - started;
    console.log(`Create in picker: on screen after ${onScreen} ms`);
    test.info().annotations.push({
      type: "timing",
      description: `Create in picker: on screen after ${onScreen} ms`,
    });
    expect(onScreen, "the screen must change before the server answers").toBeLessThan(500);
    await picker.getByRole("button", { name: "Done" }).click();
    await expect(panel.getByText("Check Pottery", { exact: true })).toBeVisible();
    await expect(panel.getByText("Check Food", { exact: true })).toBeVisible();
  });

  await test.step("the server kept both", async () => {
    await page.waitForTimeout(3000);
    await expect(async () => {
      await page.goto("/");
      await nav.getByRole("link", { name: /Check Pottery/ }).click();
      await expect(page.getByRole("list", { name: "Bookmarks" })).toContainText(
        "Check picker article",
        {
          timeout: 3000,
        },
      );
    }).toPass({ timeout: RELOAD_RETRY_MS });
    await nav.getByRole("link", { name: /Check Food/ }).click();
    await expect(page.getByRole("list", { name: "Bookmarks" })).toContainText(
      "Check picker article",
    );
  });
});
