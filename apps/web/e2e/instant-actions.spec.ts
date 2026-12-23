import { waitForAnimations } from "./support/settled";
import { expect, test, type Page } from "@playwright/test";
import { AFTER_SERVER, AT_ONCE, SLOW, slowServer } from "./support/instant";

// Every action shows its result at once, while the server is still working,
// and a refused change goes back with a plain-English notice (architecture
// pattern 14, spec 1: feedback within 100 ms). The test server is slowed down
// with the `shoebox-slow` cookie and made to refuse with `shoebox-fail`
// (testServerMood in app/library/test-library.ts).

test.beforeEach(async ({ page, context }, info) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
  await context.addCookies([
    { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
  ]);
});

const mine = (project: string) => (project === "phone" ? /Quiet cafés/ : /hip mobility/);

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
  await slowServer(page, { fail: true });

  const panel = await openBookmark(page, title);
  await panel.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  // At once it looks done… (checked after the menu has closed: while it is
  // open, the rest of the page is hidden from these lookups)
  await page.waitForTimeout(500);
  await expect(list.getByRole("button", { name: title })).toHaveCount(0);
  // …then the server says no: the bookmark comes back and the notice says why.
  await expect(page.getByRole("status")).toContainText("Couldn't save that change", AFTER_SERVER);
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

test.describe("categories (desktop sidebar)", () => {
  test.skip(({ isMobile }) => isMobile, "The sidebar is desktop only (spec 1b).");

  test("Pin and Rename change the sidebar at once on a slow server", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main" });
    await page.goto("/");
    await slowServer(page);

    // Pin: it shows among the pinned categories at once (so twice in the sidebar).
    await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Pin" }).click();
    await expect(nav.getByRole("link", { name: /Homelab/ })).toHaveCount(2, AT_ONCE);

    // Rename: the box closes and the sidebar shows the new name at once.
    await nav
      .getByRole("link", { name: /Homelab/ })
      .first()
      .click({ button: "right" });
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Servers");
    await page.getByRole("button", { name: "Rename" }).click();
    await expect(page.getByRole("dialog", { name: "Rename category" })).toHaveCount(0, AT_ONCE);
    await expect(page.getByRole("status")).toContainText("Renamed to “Servers”", AT_ONCE);
    await expect(nav.getByRole("link", { name: /Servers/ }).first()).toBeVisible(AT_ONCE);

    // Undo: the old name is back at once, while the server is still working.
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    await expect(nav.getByRole("link", { name: /Homelab/ }).first()).toBeVisible(AT_ONCE);
    await expect(nav.getByRole("link", { name: /Servers/ })).toHaveCount(0, AT_ONCE);
  });

  // Test categories in Trash are shared by every test running (testTrashed), so
  // this one lets the server refuse, and nothing is stored.
  test("Move to Trash takes a category out of the sidebar at once", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main" });
    await page.goto("/");
    await slowServer(page, { fail: true });
    await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
    await page.getByRole("button", { name: "Move to Trash" }).click();
    await expect(page.getByRole("status")).toContainText("moved to Trash", AT_ONCE);
    await expect(nav.getByRole("link", { name: /Homelab/ })).toHaveCount(0, AT_ONCE);
    // The server refuses: it comes back, and the notice says so.
    await expect(page.getByRole("status")).toContainText("Couldn't save that change", AFTER_SERVER);
    await expect(nav.getByRole("link", { name: /Homelab/ })).toBeVisible();
  });

  test("a rename the server refuses goes back, with a notice", async ({ page }) => {
    const nav = page.getByRole("navigation", { name: "Main" });
    await page.goto("/");
    await slowServer(page, { fail: true });
    await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Servers");
    await page.getByRole("button", { name: "Rename" }).click();
    await expect(nav.getByRole("link", { name: /Servers/ })).toBeVisible(AT_ONCE);
    await expect(page.getByRole("status")).toContainText("Couldn't save that change", AFTER_SERVER);
    await expect(nav.getByRole("link", { name: /Homelab/ })).toBeVisible();
  });

  test("a name that is already used keeps the Rename box open, without asking the server", async ({
    page,
  }) => {
    const nav = page.getByRole("navigation", { name: "Main" });
    await page.goto("/");
    await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("food");
    await page.getByRole("button", { name: "Rename" }).click();
    await expect(page.getByRole("dialog", { name: "Rename category" })).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("already a category called “food”");
  });
});

test.describe("the category picker on the Details tab", () => {
  async function openPicker(page: Page) {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    await slowServer(page);
    await panel.getByRole("button", { name: "Change" }).click();
    return { panel, picker: page.getByRole("dialog", { name: "Categories" }) };
  }

  test("ticking and creating categories show at once on a slow server", async ({ page }) => {
    const { panel, picker } = await openPicker(page);
    const search = picker.getByPlaceholder("Search or create a category");
    await search.fill("Travel");
    await picker.getByRole("button", { name: "Travel" }).click();
    // A new category is made and ticked at once, without waiting for the server.
    await search.fill("Pottery");
    await picker.getByRole("button", { name: /Create “Pottery”/ }).click();
    await expect(picker.getByRole("status")).toContainText("Created “Pottery”", AT_ONCE);
    await search.fill("Pottery");
    await expect(picker.getByRole("button", { name: "Pottery" })).toHaveAttribute(
      "aria-pressed",
      "true",
      AT_ONCE,
    );
    await picker.getByRole("button", { name: "Done" }).click();
    // The Details tab shows them at once.
    await expect(panel.getByText("Pottery", { exact: true })).toBeVisible(AT_ONCE);
    await expect(panel.getByText("Travel", { exact: true })).toBeVisible(AT_ONCE);
    await expect(panel.getByText("Bread", { exact: true })).toBeVisible();
    // Once the server has answered, they are still there.
    await page.waitForTimeout(SLOW * 2 + 500);
    await expect(panel.getByText("Pottery", { exact: true })).toBeVisible();
    await expect(panel.getByText("Travel", { exact: true })).toBeVisible();
  });

  // Found trying it as a user would: each tick moved the chip to the front,
  // so the next chip jumped from under the finger while picking several.
  test("ticking several chips in a row keeps every chip in its place", async ({ page }) => {
    const { picker } = await openPicker(page);
    await waitForAnimations(page);
    const chips = picker.locator("[aria-pressed]");
    const before = await chips.allInnerTexts();
    const place = async (name: string) => {
      const box = (await picker.getByRole("button", { name, exact: true }).boundingBox())!;
      return [Math.round(box.x), Math.round(box.y)];
    };
    for (const name of ["Travel", "Homelab", "Food › Bread"]) {
      const at = await place(name);
      await picker.getByRole("button", { name, exact: true }).click();
      expect(await place(name)).toEqual(at);
      expect(await chips.allInnerTexts()).toEqual(before);
    }
  });

  test("a category change the server refuses goes back, with a notice", async ({ page }) => {
    const { panel, picker } = await openPicker(page);
    await slowServer(page, { fail: true });
    const search = picker.getByPlaceholder("Search or create a category");
    await search.fill("Travel");
    await picker.getByRole("button", { name: "Travel" }).click();
    await picker.getByRole("button", { name: "Done" }).click();
    await expect(panel.getByText("Travel", { exact: true })).toBeVisible(AT_ONCE);
    await expect(page.getByRole("status").last()).toContainText(
      "Couldn't save that change",
      AFTER_SERVER,
    );
    await expect(panel.getByText("Travel", { exact: true })).toHaveCount(0);
    await expect(panel.getByText("Bread", { exact: true })).toBeVisible();
  });
});
