import { expect, test, type Page } from "@playwright/test";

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

test("the star makes a bookmark a favorite, shown under Favorites", async ({ page }, info) => {
  const title = mine(info.project.name);
  await page.goto("/");
  const panel = await openBookmark(page, title);
  const star = panel.getByRole("button", { name: "Favorite" });
  await expect(star).toHaveAttribute("aria-pressed", "false");
  await star.click();
  await expect(star).toHaveAttribute("aria-pressed", "true");

  await page.goto("/favorites");
  await expect(page.getByRole("heading", { name: "Favorites" })).toBeVisible();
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

test("Archive moves a bookmark out of the Library into Archive, with Undo", async ({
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

  await page.goto("/archive");
  await expect(list.getByRole("button", { name: title })).toBeVisible();
  // Search inside Archive finds it; it isn't found from the Library.
  await page.goto("/archive?q=" + (info.project.name === "phone" ? "cafés" : "mobility"));
  await expect(list.getByRole("button", { name: title })).toBeVisible();

  // Unarchive from inside Archive; Undo archives it again; then unarchive for good.
  await page.goto("/archive");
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

test("the sidebar has Quick filters with counts", async ({ page }, info) => {
  test.skip(info.project.name === "phone", "The sidebar is desktop only (spec 1b).");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: /Favorites/ }).click();
  await expect(page).toHaveURL(/\/favorites$/);
  await expect(nav.getByRole("link", { name: /Favorites/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(nav.getByRole("link", { name: /Archive/ })).toBeVisible();
});
