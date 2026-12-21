import { join } from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";
import { resetTestUser, seedCategories, signInPath } from "./test-user";

/**
 * The phone's tab bar on a real preview (spec 1b), against the staging
 * database: Library and Categories, a category opened from the Categories
 * tab staying in that tab, Back to the tree, and "+ New" above the bar.
 */

const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["Pixel 7"];
test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });

const FOOD = "00000000-0000-4000-8000-00000000f101";
const BREAD = "00000000-0000-4000-8000-00000000f102";

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

test("the phone tab bar works on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  await seedCategories(owner, [
    { id: FOOD, name: "Check Food", parent_id: null },
    { id: BREAD, name: "Check Bread", parent_id: FOOD },
  ]);
  await page.goto(await signInPath());
  const tabs = page.getByRole("navigation", { name: "Tabs" });
  const tab = (name: string) => tabs.getByRole("link", { name });

  await test.step("timing: how long a tap on Categories takes", async () => {
    // The owner found the first tap on Categories slow (Dec 18). This logs what the
    // tap waits for, so the number can be compared after a change.
    const isCategories = (url: string) => new URL(url).pathname === "/categories";
    const log: string[] = [];
    const started = Date.now();
    page.on("requestfinished", (r) => {
      if (!isCategories(r.url())) return;
      const t = r.timing();
      log.push(
        `${Date.now() - started} ms: /categories ${r.headers()["next-router-prefetch"] ? "prefetch" : "fetch"}, server ${Math.round(t.responseStart - t.requestStart)} ms`,
      );
    });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
    await page.waitForTimeout(3000);
    log.push(`${Date.now() - started} ms: tap`);
    const tapped = Date.now();
    await tab("Categories").click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    log.push(
      `${Date.now() - started} ms: Categories shown, ${Date.now() - tapped} ms after the tap`,
    );
    console.log(`Categories tap timing:\n${log.join("\n")}`);
    test.info().annotations.push({ type: "categories tap", description: log.join(" | ") });
    await tab("Library").click();
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  });

  await test.step("the Library tab is on, and + New sits above the bar", async () => {
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
    await expect(tabs.getByRole("link")).toHaveText(["Library", "Categories", /Review$/]);
    await expect(tab("Library")).toHaveAttribute("aria-current", "page");
    const bar = (await tabs.boundingBox())!;
    const plus = (await page
      .getByRole("button", { name: "New: save a link or write a note" })
      .boundingBox())!;
    expect(plus.y + plus.height).toBeLessThanOrEqual(bar.y);
  });

  await test.step("save a note with + New", async () => {
    await page.getByRole("button", { name: "New: save a link or write a note" }).click();
    const dialog = page.getByRole("dialog", { name: "New" });
    await dialog.getByRole("textbox", { name: "Link or note" }).fill("Tab bar check note");
    await dialog.getByRole("button", { name: "Save" }).click();
    // The save sheet's "Open it" opens the new note (spec 2.1).
    await dialog.getByRole("button", { name: "More" }).click({ timeout: 15_000 });
    await page.getByRole("menuitem", { name: "Open it" }).click();
    await expect(dialog).toBeHidden();
    // The new note opens as its own screen, with the tab bar still there.
    await expect(page.getByRole("region", { name: "Bookmark" })).toBeVisible();
    await expect(tabs).toBeVisible();
    await shot(page, "phone-tab-bar-bookmark");
    await tab("Library").click();
    await expect(page.getByRole("region", { name: "Bookmark" })).toHaveCount(0);
    await shot(page, "phone-tab-bar-library");
  });

  await test.step("Categories tab: open a category, stay in the tab, Back to the tree", async () => {
    await tab("Categories").click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    await expect(tab("Categories")).toHaveAttribute("aria-current", "page");
    await page.getByRole("switch", { name: "Show empty" }).click();
    await page.getByRole("button", { name: "Expand Check Food" }).click();
    await shot(page, "phone-tab-bar-categories");
    await page
      .getByRole("list", { name: "All categories" })
      .getByRole("link", { name: /Check Bread/ })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Check Bread" })).toBeVisible();
    await expect(tab("Categories")).toHaveAttribute("aria-current", "page");
    await shot(page, "phone-tab-bar-inside-category");
    await page.getByRole("link", { name: "Back to Categories" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Collapse Check Food" })).toBeVisible();
  });

  await test.step("dark mode", async () => {
    await page.emulateMedia({ colorScheme: "dark" });
    await shot(page, "phone-tab-bar-categories-dark");
  });
});
