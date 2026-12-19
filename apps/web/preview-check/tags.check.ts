import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { resetTestUser, seedBookmarks, signInPath } from "./test-user";

/**
 * Tags on a real preview (spec 4.3), against the staging database: add,
 * reuse, take off with Undo, open a tag, rename, merge with Undo, and remove.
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
  const notice = page.getByRole("status");
  const heading = (name: string) => page.getByRole("heading", { level: 1, name });

  async function tagsOf(title: RegExp) {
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
    await expect(
      tags.getByRole("button", { name: `Show everything tagged ${name}` }),
    ).toBeVisible();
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
    await expect(tags.getByRole("button", { name: /tagged check-noodles/ })).toBeVisible();
    await expect(tags.getByRole("button", { name: /tagged check-recipes/ })).toBeVisible();
  });

  await test.step("× takes a tag off, Undo puts it back", async () => {
    const tags = await tagsOf(/Check ramen/);
    await tags.getByRole("button", { name: "Remove tag check-noodles" }).click();
    await expect(notice).toContainText("Removed #check-noodles");
    await notice.getByRole("button", { name: "Undo" }).click();
    const again = await tagsOf(/Check ramen/);
    await expect(again.getByRole("button", { name: /tagged check-noodles/ })).toBeVisible();
  });

  await test.step("tapping a tag shows everything with it", async () => {
    const tags = await tagsOf(/Check lasagne/);
    await tags.getByRole("button", { name: "Show everything tagged check-recipe" }).click();
    await expect(heading("#check-recipe")).toBeVisible();
    await expect(list.getByRole("listitem")).toHaveCount(1);
    await expect(list).toContainText("Check lasagne");
  });

  await test.step("merge check-recipes into check-recipe, Undo, merge again", async () => {
    const tags = await tagsOf(/Check ramen/);
    await tags.getByRole("button", { name: "Show everything tagged check-recipes" }).click();
    await expect(heading("#check-recipes")).toBeVisible();
    const merge = async () => {
      await page.getByRole("button", { name: "More for #check-recipes" }).click();
      await page.getByRole("menuitem", { name: "Merge into…" }).click();
      const dialog = page.getByRole("dialog", { name: "Merge #check-recipes into…" });
      await dialog.getByRole("button", { name: /#check-recipe\b(?!s)/ }).click();
      await expect(heading("#check-recipe")).toBeVisible();
      await expect(list.getByRole("listitem")).toHaveCount(2);
    };
    await merge();
    await expect(notice).toContainText("Merged #check-recipes into #check-recipe");
    await shot(page, "tags-merged");
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(heading("#check-recipes")).toBeVisible();
    await expect(list.getByRole("listitem")).toHaveCount(1);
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
    await expect(
      tags.getByRole("button", { name: "Show everything tagged check-recipe" }),
    ).toBeVisible();
    await expect(tags).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
  });

  await test.step("rename a tag", async () => {
    await page.goto("/");
    const tags = await tagsOf(/Check ramen/);
    await tags.getByRole("button", { name: "Show everything tagged check-noodles" }).click();
    await page.getByRole("button", { name: "More for #check-noodles" }).click();
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    const dialog = page.getByRole("dialog", { name: "Rename tag" });
    // A name another tag has is refused, pointing to Merge.
    await dialog.getByRole("textbox", { name: "Name" }).fill("check-recipe");
    await dialog.getByRole("button", { name: "Rename" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Merge into");
    await dialog.getByRole("textbox", { name: "Name" }).fill("check-soup");
    await dialog.getByRole("button", { name: "Rename" }).click();
    await expect(heading("#check-soup")).toBeVisible();
    await expect(notice).toContainText("Renamed to #check-soup");
  });

  await test.step("remove a tag everywhere, with Undo", async () => {
    await page.getByRole("button", { name: "More for #check-soup" }).click();
    await page.getByRole("menuitem", { name: "Remove tag" }).click();
    await expect(heading("Library")).toBeVisible();
    await expect(notice).toContainText("Removed #check-soup from 1 bookmark");
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(heading("#check-soup")).toBeVisible();
  });
});
