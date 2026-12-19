import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { resetTestUser, seedBookmarks, signInPath } from "./test-user";

/**
 * Favorites, Archive and Move to Trash on a real preview (spec 4.5), against
 * the staging database: the star, the ⋯ menu, the Quick filters in the
 * sidebar, their counts, search inside Archive, and Undo.
 */

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

test("favorites, archive and Trash work on the preview", async ({ page }) => {
  const owner = await resetTestUser();
  await seedBookmarks(owner, [
    {
      id: "00000000-0000-4000-8000-0000000b0001",
      title: "Check pasta recipe",
      url: "https://example.com/check-pasta",
      saved_at: "2026-12-14T10:00:00Z",
    },
    {
      id: "00000000-0000-4000-8000-0000000b0002",
      title: "Check bike repair guide",
      url: "https://example.com/check-bike",
      saved_at: "2026-12-13T10:00:00Z",
    },
  ]);
  await page.goto(await signInPath());
  const nav = page.getByRole("navigation", { name: "Main" });
  const list = page.getByRole("list", { name: "Bookmarks" });
  const panel = page.getByRole("region", { name: "Bookmark" });
  const notice = page.getByRole("status");
  const side = (name: string) => nav.getByRole("link", { name: new RegExp(`^${name}`) });

  await test.step("star a bookmark: it shows under Favorites, with its count", async () => {
    await list.getByRole("button", { name: /Check pasta/ }).click();
    await panel.getByRole("button", { name: "Favorite" }).click();
    await expect(panel.getByRole("button", { name: "Favorite" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(side("Favorites")).toContainText("1");
    await side("Favorites").click();
    await expect(page.getByRole("heading", { level: 1, name: "Favorites" })).toBeVisible();
    await expect(list.getByRole("button", { name: /Check pasta/ })).toBeVisible();
    await expect(list.getByRole("button", { name: /Check bike/ })).toHaveCount(0);
    await shot(page, "favorites");
  });

  await test.step("the star stays after a reload", async () => {
    await page.reload();
    await list.getByRole("button", { name: /Check pasta/ }).click();
    await expect(panel.getByRole("button", { name: "Favorite" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  await test.step("archive a bookmark: it leaves the Library, shows in Archive and its search", async () => {
    await side("Library").click();
    await list.getByRole("button", { name: /Check bike/ }).click();
    await panel.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expect(notice).toContainText("Archived");
    await expect(list.getByRole("button", { name: /Check bike/ })).toHaveCount(0);
    await expect(side("Archive")).toContainText("1");
    await side("Archive").click();
    await expect(list.getByRole("button", { name: /Check bike/ })).toBeVisible();
    await page.getByRole("textbox", { name: "Search the library" }).fill("bike");
    await expect(list.getByRole("button", { name: /Check bike/ })).toBeVisible();
    await expect(page.getByText(/1 bookmark for “bike”/)).toBeVisible();
    await shot(page, "archive-search");
  });

  await test.step("Unarchive with Undo", async () => {
    await page.goto("/archive");
    await list.getByRole("button", { name: /Check bike/ }).click();
    await panel.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Unarchive" }).click();
    await expect(notice).toContainText("Back in the Library");
    await expect(list.getByRole("button", { name: /Check bike/ })).toHaveCount(0);
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(list.getByRole("button", { name: /Check bike/ })).toBeVisible();
  });

  await test.step("Move to Trash, then Undo", async () => {
    await side("Library").click();
    await list.getByRole("button", { name: /Check pasta/ }).click();
    await panel.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Move to Trash" }).click();
    await expect(notice).toContainText("Moved to Trash");
    await expect(list.getByRole("button", { name: /Check pasta/ })).toHaveCount(0);
    await expect(side("Favorites")).toContainText("0");
    await shot(page, "trash-undo");
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(list.getByRole("button", { name: /Check pasta/ })).toBeVisible();
    await expect(side("Favorites")).toContainText("1");
  });

  await test.step("Archive changes the screen at once; the server confirms behind it (architecture pattern 14)", async () => {
    await side("Library").click();
    await list.getByRole("button", { name: /Check pasta/ }).click();
    await panel.getByRole("button", { name: "More" }).click();
    const menuItem = page.getByRole("menuitem", { name: "Archive" });
    await menuItem.waitFor();
    const started = Date.now();
    await menuItem.click();
    await expect(notice).toContainText("Archived");
    await expect(list.getByRole("button", { name: /Check pasta/ })).toHaveCount(0);
    const onScreen = Date.now() - started;
    // The sidebar count comes from the server, so it shows when the server has answered.
    await expect(side("Archive")).toContainText("2");
    const confirmed = Date.now() - started;
    test.info().annotations.push({
      type: "timing",
      description: `Archive: on screen after ${onScreen} ms, server confirmed after ${confirmed} ms`,
    });
    console.log(`Archive: on screen after ${onScreen} ms, server confirmed after ${confirmed} ms`);
    expect(onScreen, "the screen must change before the server answers").toBeLessThan(500);
  });
});
