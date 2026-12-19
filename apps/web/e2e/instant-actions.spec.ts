import { expect, test, type Page } from "@playwright/test";

// Every action shows its result at once, while the server is still working,
// and a refused change goes back with a plain-English notice (architecture
// pattern 14, spec 1: feedback within 100 ms). The test server is slowed down
// with the `shoebox-slow` cookie and made to refuse with `shoebox-fail`
// (testServerMood in app/library/test-library.ts).

/** How long the slowed-down server takes for each change. */
const SLOW = 3000;
/** The screen must have changed well before the server answers. */
const AT_ONCE = { timeout: 1000 };

test.beforeEach(async ({ page, context }, info) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
  await context.addCookies([
    { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
  ]);
});

const mine = (project: string) => (project === "phone" ? /Quiet cafés/ : /hip mobility/);

async function slowServer(page: Page, fail = false) {
  await page
    .context()
    .addCookies([
      { name: "shoebox-slow", value: String(SLOW), url: "http://localhost:3100" },
      ...(fail ? [{ name: "shoebox-fail", value: "1", url: "http://localhost:3100" }] : []),
    ]);
}

async function openBookmark(page: Page, title: RegExp) {
  const open = page.getByRole("region", { name: "Bookmark" });
  if (await open.isVisible()) await open.getByRole("button", { name: "Close" }).click();
  await page.getByRole("list", { name: "Bookmarks" }).getByRole("button", { name: title }).click();
  return page.getByRole("region", { name: "Bookmark" });
}

test("the star, Archive, Move to Trash and Undo change the screen at once on a slow server", async ({
  page,
}, info) => {
  const title = mine(info.project.name);
  const list = page.getByRole("list", { name: "Bookmarks" });
  await page.goto("/");
  await slowServer(page);

  // Star: the panel's star and the row's star both fill in at once.
  let panel = await openBookmark(page, title);
  await panel.getByRole("button", { name: "Favorite" }).click();
  await expect(panel.getByRole("button", { name: "Favorite" })).toHaveAttribute(
    "aria-pressed",
    "true",
    AT_ONCE,
  );
  if (info.project.name === "desktop")
    await expect(
      list.getByRole("button", { name: title }).getByRole("img", { name: "Favorite" }),
    ).toHaveClass(/fill-current/, AT_ONCE);

  // Archive: the notice shows and the bookmark leaves the list at once.
  panel = await openBookmark(page, title);
  await panel.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByRole("status")).toContainText("Archived", AT_ONCE);
  await expect(list.getByRole("button", { name: title })).toHaveCount(0, AT_ONCE);

  // Undo: it is back at once.
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(list.getByRole("button", { name: title })).toBeVisible(AT_ONCE);

  // Move to Trash: gone at once, and still gone once the server has answered.
  panel = await openBookmark(page, title);
  await panel.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await expect(page.getByRole("status")).toContainText("Moved to Trash", AT_ONCE);
  await expect(list.getByRole("button", { name: title })).toHaveCount(0, AT_ONCE);
  await page.waitForTimeout(SLOW * 2 + 500);
  await expect(list.getByRole("button", { name: title })).toHaveCount(0);
});

test("a change the server refuses goes back, with a plain-English notice", async ({
  page,
}, info) => {
  const title = mine(info.project.name);
  const list = page.getByRole("list", { name: "Bookmarks" });
  await page.goto("/");
  await slowServer(page, true);

  const panel = await openBookmark(page, title);
  await panel.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  // At once it looks done… (checked after the menu has closed: while it is
  // open, the rest of the page is hidden from these lookups)
  await page.waitForTimeout(500);
  await expect(list.getByRole("button", { name: title })).toHaveCount(0);
  // …then the server says no: the bookmark comes back and the notice says why.
  await expect(page.getByRole("status")).toContainText("Couldn't save that change", {
    timeout: SLOW + 3000,
  });
  await expect(list.getByRole("button", { name: title })).toBeVisible();
});

test("closing the page while a change is still saving asks first", async ({ page }, info) => {
  const title = mine(info.project.name);
  await page.goto("/");
  await slowServer(page);
  const panel = await openBookmark(page, title);
  await panel.getByRole("button", { name: "Favorite" }).click();
  // The server is still working: the browser asks before the page goes.
  const asked = page.waitForEvent("dialog");
  await page.close({ runBeforeUnload: true });
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.dismiss();
  expect(page.isClosed()).toBe(false);
});

test("once the server has answered, the page closes without asking", async ({ page }, info) => {
  const title = mine(info.project.name);
  await page.goto("/");
  const panel = await openBookmark(page, title);
  await panel.getByRole("button", { name: "Favorite" }).click();
  await expect(
    page.getByRole("list", { name: "Bookmarks" }).getByRole("button", { name: title }),
  ).toBeVisible();
  await page.waitForTimeout(1000);
  let asked = false;
  page.on("dialog", (d) => {
    asked = true;
    void d.accept();
  });
  await page.close({ runBeforeUnload: true });
  await expect.poll(() => page.isClosed()).toBe(true);
  expect(asked).toBe(false);
});
