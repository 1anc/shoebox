import { join } from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { resetTestUser, seedBookmarks, signInPath } from "./test-user";

/**
 * Tags on a real preview (spec 4.3), against the staging database: add,
 * reuse, take off with Undo, and (right-click on a tag) merge with Undo,
 * rename, and remove.
 */

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

test("tags work on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  await seedBookmarks(owner, [
    {
      id: "00000000-0000-4000-8000-0000000b0201",
      title: "Check lasagne",
      url: "https://example.com/check-lasagne",
      saved_at: "2026-12-14T10:00:00Z",
    },
    {
      id: "00000000-0000-4000-8000-0000000b0202",
      title: "Check ramen",
      url: "https://example.com/check-ramen",
      saved_at: "2026-12-13T10:00:00Z",
    },
  ]);
  await page.goto(await signInPath());
  const list = page.getByRole("list", { name: "Bookmarks" });
  const panel = page.getByRole("region", { name: "Bookmark" });
  // The Undo notice (the Saved copy tab has its own hidden status line).
  const notice = page.getByRole("status").and(page.locator("[aria-live]"));
  // A tag shows on a bookmark when its × is there.
  const has = (tags: Locator, name: string) =>
    tags.getByRole("button", { name: `Remove tag ${name}`, exact: true });
  // Right-click a tag pill and pick from its menu (long-press on the phone).
  async function manage(tags: Locator, name: string, item: string) {
    await tags
      .getByRole("listitem")
      // The inner locator is looked up inside each list item, so it starts from page.
      .filter({ has: page.getByRole("button", { name: `Remove tag ${name}`, exact: true }) })
      .click({ button: "right" });
    await page.getByRole("menuitem", { name: item }).click();
  }

  async function tagsOf(title: RegExp) {
    // Changes show at once and save in the background (spec 1): wait for any
    // save on screen to finish first, or the reload would leave it behind.
    await expect(page.locator('ul[aria-label="Tags"][aria-busy="true"]')).toHaveCount(0, {
      timeout: 15_000,
    });
    await page.goto("/");
    await list.getByRole("button", { name: title }).click();
    await panel.getByRole("tab", { name: /Details/ }).click();
    return panel.getByRole("list", { name: "Tags", exact: true });
  }

  async function add(title: RegExp, name: string) {
    const tags = await tagsOf(title);
    await tags.getByRole("button", { name: "Add tag" }).click();
    const box = panel.getByRole("textbox", { name: "Add a tag" });
    await box.fill(name);
    await box.press("Enter");
    await expect(has(tags, name)).toBeVisible();
    // It shows at once and saves in the background: wait for the save.
    await expect(tags).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
    return tags;
  }

  await test.step("add tags; an existing tag is reused, ignoring capitals", async () => {
    await add(/Check lasagne/, "check-recipe");
    await add(/Check ramen/, "check-recipes");
    await add(/Check ramen/, "check-noodles");
    // The box stays open after Enter, ready for the next tag.
    await panel.getByRole("textbox", { name: "Add a tag" }).fill("CHECK-REC");
    await expect(
      panel
        .getByRole("list", { name: "Offered tags" })
        .getByRole("button", { name: "#check-recipe", exact: true }),
    ).toBeVisible();
    await shot(page, "tags-details");
  });

  await test.step("the tags stay after a reload", async () => {
    const tags = await tagsOf(/Check ramen/);
    await expect(has(tags, "check-noodles")).toBeVisible();
    await expect(has(tags, "check-recipes")).toBeVisible();
  });

  await test.step("× takes a tag off, Undo puts it back", async () => {
    const tags = await tagsOf(/Check ramen/);
    await tags.getByRole("button", { name: "Remove tag check-noodles" }).click();
    await expect(notice).toContainText("Removed #check-noodles");
    await notice.getByRole("button", { name: "Undo" }).click();
    // Wait for Undo to finish before reloading, or the reload cancels it.
    await expect(has(tags, "check-noodles")).toBeVisible({ timeout: 15_000 });
    const again = await tagsOf(/Check ramen/);
    await expect(has(again, "check-noodles")).toBeVisible();
  });

  await test.step("merge check-recipes into check-recipe by right-click, Undo, merge again", async () => {
    const merge = async () => {
      const tags = await tagsOf(/Check ramen/);
      await manage(tags, "check-recipes", "Merge into…");
      const dialog = page.getByRole("dialog", { name: "Merge #check-recipes into…" });
      await dialog.getByRole("button", { name: /#check-recipe\b(?!s)/ }).click();
      await expect(has(tags, "check-recipe")).toBeVisible();
      await expect(has(tags, "check-recipes")).toHaveCount(0);
      return tags;
    };
    await merge();
    await expect(notice).toContainText("Merged #check-recipes into #check-recipe");
    await shot(page, "tags-merged");
    const merged = page.getByRole("list", { name: "Tags", exact: true });
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(has(merged, "check-recipes")).toBeVisible({ timeout: 15_000 });
    const back = await tagsOf(/Check ramen/);
    await expect(has(back, "check-recipes")).toBeVisible();
    // The lasagne kept its own #check-recipe.
    await expect(has(await tagsOf(/Check lasagne/), "check-recipe")).toBeVisible();
    await merge();
  });

  await test.step("the old name finds the merged tag", async () => {
    const tags = await tagsOf(/Check ramen/);
    await tags.getByRole("button", { name: "Remove tag check-recipe" }).click();
    await tags.getByRole("button", { name: "Add tag" }).click();
    await panel.getByRole("textbox", { name: "Add a tag" }).fill("check-recipes");
    // Not offered as a new tag: it's the old name of #check-recipe.
    await expect(panel.getByRole("button", { name: /New tag/ })).toHaveCount(0);
    await panel.getByRole("textbox", { name: "Add a tag" }).press("Enter");
    await expect(has(tags, "check-recipe")).toBeVisible();
    await expect(tags).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
  });

  await test.step("rename a tag by right-click", async () => {
    const tags = await tagsOf(/Check ramen/);
    await manage(tags, "check-noodles", "Rename…");
    const dialog = page.getByRole("dialog", { name: "Rename tag" });
    // A name another tag has is refused, pointing to Merge.
    await dialog.getByRole("textbox", { name: "Name" }).fill("check-recipe");
    await dialog.getByRole("button", { name: "Rename" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Merge into");
    await dialog.getByRole("textbox", { name: "Name" }).fill("check-soup");
    await dialog.getByRole("button", { name: "Rename" }).click();
    await expect(notice).toContainText("Renamed to #check-soup");
    await expect(has(tags, "check-soup")).toBeVisible();
    // Managing a tag never leaves the bookmark.
    await expect(panel).toBeVisible();
  });

  await test.step("remove a tag everywhere by right-click, with Undo", async () => {
    const tags = await tagsOf(/Check ramen/);
    await manage(tags, "check-soup", "Remove tag");
    await expect(notice).toContainText("Removed #check-soup from 1 bookmark");
    await expect(has(tags, "check-soup")).toHaveCount(0);
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(has(tags, "check-soup")).toBeVisible({ timeout: 15_000 });
    await expect(has(await tagsOf(/Check ramen/), "check-soup")).toBeVisible();
  });

  await test.step("tapping a tag shows the Library filtered by it", async () => {
    const tags = await tagsOf(/Check ramen/);
    await tags.getByRole("button", { name: "Show everything tagged check-soup" }).click();
    await expect(page).toHaveURL(/[?&]tag=/);
    await expect(list.getByRole("listitem")).toHaveCount(1, { timeout: 15_000 });
    await expect(list.getByRole("button", { name: /Check ramen/ })).toBeVisible();
    const row = page.getByRole("toolbar", { name: "Filters" });
    await row.getByRole("button", { name: "Filters" }).click();
    const filters = page.getByRole("dialog", { name: "Filters" });
    await filters.getByRole("textbox", { name: "Find a tag to filter by" }).fill("check-so");
    await expect(
      filters.getByRole("group", { name: "Tags to filter by" }).getByRole("button", {
        name: /#check-soup/,
      }),
    ).toContainText("1");
    await page.keyboard.press("Escape");
    await row.getByRole("button", { name: /check-soup/ }).click();
    await expect(page).not.toHaveURL(/tag=/);
  });
});
