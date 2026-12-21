import { expect, test, type Page } from "@playwright/test";
import { AFTER_SERVER, AT_ONCE, slowServer } from "./support/instant";

// Favorites, Archive and Move to Trash (spec 4.5) on the made-up test library.
// The test server keeps changes in memory (testChanges). Each test gets its own
// `shoebox-test` cookie, so its changes are invisible to tests running beside it.

test.beforeEach(async ({ page, context }, info) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
  await context.addCookies([
    { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
  ]);
});

/** The bookmark each test works with. */
const mine = (project: string) => (project === "phone" ? /Quiet cafés/ : /hip mobility/);

async function openBookmark(page: Page, title: RegExp) {
  // On a phone an open bookmark covers the list: close it first.
  const open = page.getByRole("region", { name: "Bookmark" });
  if (await open.isVisible()) await open.getByRole("button", { name: "Close" }).click();
  await page.getByRole("list", { name: "Bookmarks" }).getByRole("button", { name: title }).click();
  return page.getByRole("region", { name: "Bookmark" });
}

test("the star makes a bookmark a favorite, shown with the Favorites filter", async ({
  page,
}, info) => {
  const title = mine(info.project.name);
  await page.goto("/");
  const panel = await openBookmark(page, title);
  const star = panel.getByRole("button", { name: "Favorite" });
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");

  // Favorites is the Library with the Favorites filter on, not its own screen
  // (the owner, 2026-12-19). The old address still lands there.
  await page.goto("/favorites");
  await expect(page).toHaveURL(/\/\?favorite=1$/);
  await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  await expect(
    page.getByRole("toolbar", { name: "Filters" }).getByRole("button", {
      name: "Remove filter Favorites",
    }),
  ).toBeVisible();
  const list = page.getByRole("list", { name: "Bookmarks" });
  await expect(list.getByRole("button", { name: title })).toBeVisible();
  // The row's star is filled in, so it reads as "on" (the owner, 2026-12-18).
  await expect(
    list.getByRole("button", { name: title }).getByRole("img", { name: "Favorite" }),
  ).toHaveClass(/fill-current/);
  // The test library's other favorite is there too; unstarred ones are not.
  await expect(list.getByRole("button", { name: /sourdough starter/ })).toBeVisible();
  await expect(list.getByRole("button", { name: /Sleep spindles/ })).toHaveCount(0);

  // Unstar it again: it leaves Favorites.
  const again = await openBookmark(page, title);
  await again.getByRole("button", { name: "Favorite" }).click();
  // It leaves the list, so its open screen closes too. On a phone that takes
  // the bookmark's step off the history first (Issue #64); reloading during
  // that step would land on the page before.
  await expect(list.getByRole("button", { name: title })).toHaveCount(0);
  await expect(again).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => JSON.stringify(history.state ?? {})))
    .not.toContain("shoeboxBookmark");
  // The star is saved in the background, so a reload straight away can come
  // before the save: reload until it shows.
  await expect(async () => {
    await page.reload();
    await expect(list.getByRole("button", { name: title })).toHaveCount(0, { timeout: 1000 });
  }).toPass();
});

test("Archive moves a bookmark out of the Library, shown with the Archived filter, with Undo", async ({
  page,
}, info) => {
  const title = mine(info.project.name);
  await page.goto("/");
  const panel = await openBookmark(page, title);
  await panel.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  const list = page.getByRole("list", { name: "Bookmarks" });
  await expect(page.getByRole("status")).toContainText("Archived");
  await expect(list.getByRole("button", { name: title })).toHaveCount(0);

  // The old Archive address lands on the Library with the Archived filter on.
  await page.goto("/archive");
  await expect(page).toHaveURL(/\/\?archived=1$/);
  await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  await expect(list.getByRole("button", { name: title })).toBeVisible();
  // Search with the Archived filter finds it, and the old address keeps the words.
  const word = info.project.name === "phone" ? "cafés" : "mobility";
  await page.goto("/archive?q=" + word);
  await expect(page).toHaveURL(/\?q=.+&archived=1$/);
  await expect(list.getByRole("button", { name: title })).toBeVisible();

  // Unarchive with the Archived filter on; Undo archives it again; then unarchive for good.
  await page.goto("/?archived=1");
  await (await openBookmark(page, title)).getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Unarchive" }).click();
  await expect(page.getByRole("status")).toContainText("Back in the Library");
  await expect(list.getByRole("button", { name: title })).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(list.getByRole("button", { name: title })).toBeVisible();
  await (await openBookmark(page, title)).getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Unarchive" }).click();
  await page.goto("/");
  await expect(list.getByRole("button", { name: title })).toBeVisible();
});

test("Move to Trash takes a bookmark out of the list, and Undo brings it back", async ({
  page,
}, info) => {
  const title = mine(info.project.name);
  await page.goto("/");
  const panel = await openBookmark(page, title);
  await panel.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  const list = page.getByRole("list", { name: "Bookmarks" });
  await expect(page.getByRole("status")).toContainText("Moved to Trash");
  await expect(list.getByRole("button", { name: title })).toHaveCount(0);
  await expect(panel).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(list.getByRole("button", { name: title })).toBeVisible();
});

test("the sidebar has no Quick filters", async ({ page }, info) => {
  test.skip(info.project.name === "phone", "The sidebar is desktop only (spec 1b).");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: /Library/ })).toBeVisible();
  await expect(nav.getByText("Quick filters")).toHaveCount(0);
  for (const name of [/Favorites/, /Archive/, /Trash/])
    await expect(nav.getByRole("link", { name })).toHaveCount(0);
});

test("Trash opens from the Library's ⋯ menu, with its count", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "More for the Library" }).click();
  const trash = page.getByRole("menuitem", { name: /Trash/ });
  await expect(trash).toContainText(/\d/);
  await trash.click();
  await expect(page).toHaveURL(/\/trash$/);
  await expect(page.getByRole("heading", { level: 1, name: "Trash" })).toBeVisible();
});

test("the ⋯ menu with Trash is only on the Library, not inside a category", async ({ page }) => {
  await page.goto("/c/bread");
  await expect(page.getByRole("button", { name: "More for the Library" })).toHaveCount(0);
});

test("the Favorites chip narrows the list at once, even while a star is still saving (Issue #126)", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "The filter row is the same on a phone; once is enough");
  await page.goto("/");
  const panel = await openBookmark(page, /hip mobility/);
  // Every save takes 3 s, and the list for a new filter waits behind it.
  await slowServer(page);
  await panel.getByRole("button", { name: "Favorite" }).click();
  await page
    .getByRole("toolbar", { name: "Filters" })
    .getByRole("button", { name: "Favorites", exact: true })
    .click();
  const list = page.getByRole("list", { name: "Bookmarks" });
  await expect(list.getByRole("button", { name: /Sleep spindles/ })).toHaveCount(0, AT_ONCE);
  await expect(list.getByRole("button", { name: /hip mobility/ })).toBeVisible(AT_ONCE);
  await expect(list.getByRole("button", { name: /sourdough starter/ })).toBeVisible(AT_ONCE);
  // Then the server's own Favorites list arrives, with the same bookmarks.
  await expect(page).toHaveURL(/favorite=1/, AFTER_SERVER);
  await expect(list.getByRole("button", { name: /hip mobility/ })).toBeVisible();
  await expect(list.getByRole("button", { name: /Sleep spindles/ })).toHaveCount(0);
});
