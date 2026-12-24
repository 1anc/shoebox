import { join } from "node:path";
import { expect, test, type Page } from "./diagnostics";
import { RELOAD_RETRY_MS, resetTestUser, seedBookmarks, signInPath } from "./test-user";

/**
 * Favorites, Archive and Move to Trash on a real preview (spec 4.5), against
 * the staging database: the star, the ⋯ menu, the Favorites chip and the
 * Archived filter on the Library (the old /favorites and /archive addresses
 * land there), search with the Archived filter, Trash from the Library's ⋯
 * menu with its count, and Undo.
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
  const filterRow = page.getByRole("toolbar", { name: "Filters" });

  await test.step("star a bookmark: the Favorites chip on the Library shows it", async () => {
    await list.getByRole("button", { name: /Check pasta/ }).click();
    await panel.getByRole("button", { name: "Favorite" }).click();
    await expect(panel.getByRole("button", { name: "Favorite" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    // No Quick filters in the sidebar any more (the owner, 2026-12-19).
    await expect(side("Favorites")).toHaveCount(0);
    await filterRow.getByRole("button", { name: "Favorites", exact: true }).click();
    // The list narrows at once (Issue #126).
    await expect(list.getByRole("button", { name: /Check bike/ })).toHaveCount(0);
    await expect(list.getByRole("button", { name: /Check pasta/ })).toBeVisible();
    // The address follows once the star has saved: Next.js changes it only
    // after the server actions started before it (Issue #126).
    await expect(page).toHaveURL(/favorite=1/, { timeout: 15_000 });
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
    await expect(list.getByRole("button", { name: /Check pasta/ })).toBeVisible();
    await shot(page, "favorites");
    // The old Favorites address lands on the same filtered Library.
    await page.goto("/favorites");
    await expect(page).toHaveURL(/\/\?favorite=1$/);
    await expect(list.getByRole("button", { name: /Check pasta/ })).toBeVisible();
  });

  await test.step("the star stays after a reload", async () => {
    await page.reload();
    await list.getByRole("button", { name: /Check pasta/ }).click();
    await expect(panel.getByRole("button", { name: "Favorite" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  await test.step("archive a bookmark: it leaves the Library, shows with the Archived filter and its search", async () => {
    await page.goto("/");
    await list.getByRole("button", { name: /Check bike/ }).click();
    await panel.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    await expect(notice).toContainText("Archived");
    await expect(list.getByRole("button", { name: /Check bike/ })).toHaveCount(0);
    await filterRow.getByRole("button", { name: /^Filters/ }).click();
    const filters = page.getByRole("dialog", { name: "Filters" });
    await filters.getByRole("switch", { name: "Archived" }).click();
    await expect(page).toHaveURL(/archived=1/);
    await page.keyboard.press("Escape");
    await expect(filters).toHaveCount(0);
    await expect(list.getByRole("button", { name: /Check bike/ })).toBeVisible();
    await page.getByRole("textbox", { name: "Search the library" }).fill("bike");
    await expect(list.getByRole("button", { name: /Check bike/ })).toBeVisible();
    await expect(page.getByText(/1 bookmark for “bike”/)).toBeVisible();
    await shot(page, "archive-search");
  });

  await test.step("Unarchive with Undo", async () => {
    // The old Archive address lands on the Library with the Archived filter on.
    await page.goto("/archive");
    await expect(page).toHaveURL(/\/\?archived=1$/);
    await list.getByRole("button", { name: /Check bike/ }).click();
    await panel.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Unarchive" }).click();
    await expect(notice).toContainText("Back in the Library");
    await expect(list.getByRole("button", { name: /Check bike/ })).toHaveCount(0);
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(list.getByRole("button", { name: /Check bike/ })).toBeVisible();
  });

  await test.step("Move to Trash, then Undo; Trash opens from the Library's ⋯ menu", async () => {
    await page.goto("/");
    await list.getByRole("button", { name: /Check pasta/ }).click();
    await panel.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Move to Trash" }).click();
    await expect(notice).toContainText("Moved to Trash");
    await expect(list.getByRole("button", { name: /Check pasta/ })).toHaveCount(0);
    await shot(page, "trash-undo");
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(list.getByRole("button", { name: /Check pasta/ })).toBeVisible();
    await page.getByRole("button", { name: "More for the Library" }).click();
    const trash = page.getByRole("menuitem", { name: /Trash/ });
    await expect(trash).toContainText("0");
    await shot(page, "library-more-menu");
    await trash.click();
    await expect(page.getByRole("heading", { level: 1, name: "Trash" })).toBeVisible();
    // Trash belongs to the Library, so the sidebar marks Library.
    await expect(side("Library")).toHaveAttribute("aria-current", "page");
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
    // The server has confirmed once the change shows after a reload. Wait a
    // moment first: leaving while it's still saving asks "Leave page?".
    await page.waitForTimeout(2000);
    await expect
      .poll(
        async () => {
          await page.goto("/?archived=1");
          return list.getByRole("button", { name: /Check pasta/ }).count();
        },
        { timeout: RELOAD_RETRY_MS },
      )
      .toBe(1);
    const confirmed = Date.now() - started;
    test.info().annotations.push({
      type: "timing",
      description: `Archive: on screen after ${onScreen} ms, server confirmed within ${confirmed} ms`,
    });
    console.log(`Archive: on screen after ${onScreen} ms, server confirmed within ${confirmed} ms`);
    expect(onScreen, "the screen must change before the server answers").toBeLessThan(500);
  });
});
