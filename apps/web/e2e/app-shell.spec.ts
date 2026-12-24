import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { waitForAnimations } from "./support/settled";

// These run on the made-up test library (app/library/test-library.ts).
// Never load real sites in tests.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

test("a clicked bookmark opens in the panel, and × closes it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /sourdough starter/ }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await expect(panel.getByRole("tab", { name: "Page", selected: true })).toBeVisible();
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);
});

test("the app remembers that the panel was closed", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /sourdough starter/ }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await page.reload();
  await expect(page.getByRole("region", { name: "Bookmark" })).toHaveCount(0);
  // Clicking a bookmark opens it again.
  await page.getByRole("button", { name: /hip mobility/ }).click();
  await expect(page.getByRole("region", { name: "Bookmark" })).toBeVisible();
});

test("a bookmark with no category shows Inbox", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Gift ideas/ })).toContainText("Inbox");
});

test("the library passes the accessibility scan, with the panel open", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /homelab rack/ }).click();
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test.describe("bookmark page tabs", () => {
  test("VIEW-1: a site that refuses frames shows the fallback at once, not an empty frame", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Quiet cafés/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel.getByText("allaboutberlin.com can't be shown here")).toBeVisible();
    await expect(panel.getByRole("link", { name: "Open in new tab" })).toHaveAttribute(
      "href",
      "https://www.allaboutberlin.com/guides/cafes",
    );
    await expect(panel.locator("iframe")).toHaveCount(0);
  });

  test("a site that allows frames is shown in a sandboxed frame", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Sleep spindles/ }).click();
    const frame = page.getByRole("region", { name: "Bookmark" }).locator("iframe");
    await expect(frame).toHaveAttribute("src", "https://www.nature.com/articles/example");
    await expect(frame).toHaveAttribute("sandbox", /allow-scripts/);
  });

  test("Details shows categories, tags and the note, with a dot on the tab", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel.getByLabel("has a note")).toBeVisible();
    await panel.getByRole("tab", { name: /Details/ }).click();
    await expect(panel.getByRole("heading", { name: /sourdough starter/ })).toBeVisible();
    await expect(panel.getByText("Try the fridge method in January.")).toBeVisible();
    await expect(panel).toContainText("#sourdough");
  });

  test("Details shows the Save history, starting with the first save (#16)", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    const history = panel.getByRole("list", { name: "Save history" });
    await expect(history.getByRole("listitem")).toHaveCount(1);
    await expect(history).toContainText("12 Dec");
    await expect(history).toContainText("Vivaldi extension · first save");
  });

  test("Change opens the category picker with the bookmark's categories ticked (#10)", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Change" }).click();
    const picker = page.getByRole("dialog", { name: "Categories" });
    await expect(picker.getByRole("button", { name: "Food › Bread" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await waitForAnimations(page);
    const scan = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(scan.violations.map((v) => v.id)).toEqual([]);
  });

  // Spec 2.1, Issue #137: the made-up answer for this page is Homelab, then
  // Travel. The test library is small, so its other categories follow.
  test("the category picker's guesses come from the page", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /homelab rack/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Change" }).click();
    const picker = page.getByRole("dialog", { name: "Categories" });
    await expect(picker.locator("button[aria-pressed]")).toHaveText([
      "Browse all",
      "Homelab",
      "Travel",
      "Food",
      "Food › Bread",
    ]);
  });

  test('a bookmark that "needs details" says so, with Retry now (spec 2.3)', async ({ page }) => {
    await page.goto("/");
    const row = page.getByRole("button", { name: /Sleep spindles/ });
    await expect(row).toContainText("Needs details");
    await row.click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    const banner = panel.getByRole("status").filter({ hasText: "couldn’t read this page yet" });
    await expect(banner).toBeVisible();
    await expect(banner.getByRole("button", { name: "Retry now" })).toBeEnabled();
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });

  test("a bookmark always opens on Page", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    await page.getByRole("tab", { name: /Details/ }).click();
    await page.getByRole("button", { name: "Close" }).click(); // on a phone the panel covers the list
    await page.getByRole("button", { name: /homelab rack/ }).click();
    await expect(page.getByRole("tab", { name: "Page", selected: true })).toBeVisible();
  });

  test("a text note shows Details only", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Gift ideas/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel.getByRole("tablist")).toHaveCount(0);
    await expect(panel.getByText("The blue merino scarf from the market.")).toBeVisible();
  });
});

test.describe("categories in the sidebar (spec 4.1)", () => {
  test.skip(({ isMobile }) => isMobile, "The sidebar is desktop only");

  test("the tree opens, remembers it, and a category shows its bookmarks with its subcategories'", async ({
    page,
  }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: /Inbox/ })).toContainText("1");
    await nav.getByRole("button", { name: "Expand Food" }).click();
    await nav.getByRole("link", { name: /Bread/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Bread" })).toBeVisible();
    await expect(page.getByRole("button", { name: /sourdough starter/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /homelab rack/ })).toHaveCount(0);
    // Food holds Bread, so opening Food shows the same bookmark.
    await nav.getByRole("link", { name: /^Food/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Food" })).toBeVisible();
    await expect(page.getByRole("button", { name: /sourdough starter/ })).toBeVisible();
    await page.reload();
    await expect(nav.getByRole("button", { name: "Collapse Food" })).toBeVisible();
    await page.getByRole("link", { name: "Back to the Library" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  });

  test("the Inbox shows only bookmarks with no category", async ({ page }) => {
    await page.goto("/inbox");
    await expect(page.getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
    await expect(page.getByRole("list", { name: "Bookmarks" }).getByRole("listitem")).toHaveCount(
      1,
    );
  });

  test("Find a category lists matches with their path", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("button", { name: "Find a category" }).click();
    await nav.getByRole("textbox", { name: "Find a category" }).fill("bre");
    await expect(nav.getByRole("list", { name: "Found categories" })).toContainText("Food › Bread");
  });

  test("Collapse all closes every open branch, and is only there when one is open", async ({
    page,
  }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    const collapseAll = nav.getByRole("button", { name: "Collapse all categories" });
    await expect(collapseAll).toHaveCount(0);
    await nav.getByRole("button", { name: "Expand Food" }).click();
    await collapseAll.click();
    await expect(nav.getByRole("button", { name: "Expand Food" })).toBeVisible();
    await expect(nav.getByRole("link", { name: /Bread/ })).toHaveCount(0);
    await expect(collapseAll).toHaveCount(0);
    await page.reload();
    await expect(nav.getByRole("button", { name: "Expand Food" })).toBeVisible();
  });

  test("a clicked category is marked at once, before its page arrives", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    // Hold the server's answer for the category back a little.
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route("**/c/homelab**", async (route) => {
      await held;
      await route.continue();
    });
    await nav.getByRole("link", { name: /Homelab/ }).click();
    await expect(nav.getByRole("link", { name: /Homelab/ })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // Only the list waits; the top of the screen never fades (the owner, 2026-12-21).
    const busy = page.locator('[aria-busy="true"]');
    await expect(busy.getByRole("list", { name: "Bookmarks" })).toBeVisible();
    await expect(page.getByRole("main")).not.toHaveAttribute("aria-busy", "true");
    release();
    await expect(page.getByRole("heading", { level: 1, name: "Homelab" })).toBeVisible();
    await expect(busy).toHaveCount(0);
  });

  test("right-click on a category opens its menu: Pin, Rename, Move to and Move to Trash", async ({
    page,
  }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
    const menu = page.getByRole("menu");
    for (const item of ["Pin", "Change icon…", "Rename…", "Move to…", "Move to Trash…"])
      await expect(menu.getByRole("menuitem", { name: item })).toBeVisible();
    // The open menu hides the page behind it from screen readers, so scan the menu.
    const scan = await new AxeBuilder({ page }).include('[role="menu"]').analyze();
    expect(scan.violations.map((v) => v.id)).toEqual([]);

    await menu.getByRole("menuitem", { name: "Rename…" }).click();
    const rename = page.getByRole("dialog", { name: "Rename category" });
    await expect(rename.getByRole("textbox", { name: "Name" })).toHaveValue("Homelab");
    await expect(rename.getByRole("button", { name: "Rename" })).toBeDisabled();
    await page.keyboard.press("Escape");

    // Bread lives in Food: it can go to the top level, Homelab or Travel, not back into Food.
    await nav.getByRole("button", { name: "Expand Food" }).click();
    await nav.getByRole("link", { name: /Bread/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to…" }).click();
    const places = page.getByRole("list", { name: "Places" });
    await expect(places.getByRole("button")).toHaveText(["Top level", "Homelab", "Travel"]);
    await page.keyboard.press("Escape");

    await nav.getByRole("link", { name: /^Food/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
    const trash = page.getByRole("dialog", { name: "Move “Food” to Trash?" });
    await expect(trash).toContainText("Its 1 subcategory goes too.");
    await expect(trash.getByRole("button", { name: "Move to Trash" })).toBeVisible();
  });

  test("an open category has a ⋯ button with the same menu", async ({ page }) => {
    await page.goto("/c/bread");
    await page.getByRole("button", { name: "More for Bread" }).click();
    await expect(page.getByRole("menuitem", { name: "Move to Trash…" })).toBeVisible();
  });

  test("Move to Trash shows the Undo notice, also for the open category", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
    await page.getByRole("button", { name: "Move to Trash" }).click();
    const notice = page.getByRole("status").filter({ hasText: "moved to Trash" });
    await expect(notice).toContainText("“Homelab” moved to Trash");
    await expect(nav.getByRole("link", { name: /Homelab/ })).toHaveCount(0);
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(nav.getByRole("link", { name: /Homelab/ })).toBeVisible();

    await page.goto("/c/homelab");
    await page.getByRole("button", { name: "More for Homelab" }).click();
    await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
    await page.getByRole("button", { name: "Move to Trash" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(notice).toContainText("“Homelab” moved to Trash");
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(nav.getByRole("link", { name: /Homelab/ })).toBeVisible();
  });

  test("Rename and Move to also show the Undo notice", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    await page.getByRole("textbox", { name: "Name" }).fill("Servers");
    await page.getByRole("button", { name: "Rename" }).click();
    await expect(page.getByRole("status")).toContainText("Renamed to “Servers”");
    await expect(page.getByRole("status").getByRole("button", { name: "Undo" })).toBeVisible();

    await nav.getByRole("button", { name: "Expand Food" }).click();
    await nav.getByRole("link", { name: /Bread/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to…" }).click();
    await page
      .getByRole("list", { name: "Places" })
      .getByRole("button", { name: "Homelab" })
      .click();
    await expect(page.getByRole("status")).toContainText("Moved “Bread” into “Homelab”");
  });

  test("Change icon: search, pick, and Undo; the icon goes to Recent (spec 4.2)", async ({
    page,
  }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Change icon…" }).click();
    const dialog = page.getByRole("dialog", { name: "Change icon" });
    await expect(dialog.getByRole("button", { name: "server" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await dialog.getByRole("textbox", { name: "Search icons" }).fill("bread");
    await dialog
      .getByRole("list", { name: "Found icons" })
      .getByRole("button", { name: "croissant" })
      .click();
    const scan = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(scan.violations.map((v) => v.id)).toEqual([]);
    await dialog.getByRole("button", { name: "Use this icon" }).click();
    await expect(page.getByRole("status")).toContainText("Icon changed for “Homelab”");

    await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Change icon…" }).click();
    await expect(
      page.getByRole("list", { name: "Recent icons" }).getByRole("button", { name: "croissant" }),
    ).toBeVisible();
  });
});

test("a new category offers Choose icon, with Skip (spec 2.1)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /sourdough starter/ }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("tab", { name: /Details/ }).click();
  await panel.getByRole("button", { name: "Change" }).click();
  await page.getByRole("textbox", { name: "Search or create a category" }).fill("Pastry");
  await page
    .getByRole("button", { name: /Create/ })
    .first()
    .click();
  await expect(page.getByText("Created “Pastry”")).toBeVisible();
  await page.getByRole("button", { name: "Choose icon" }).click();
  const icons = page.getByRole("dialog", { name: "Choose an icon for “Pastry”" });
  await expect(icons.getByRole("button", { name: "Skip" })).toBeVisible();
  await icons.getByRole("button", { name: "Skip" }).click();
  await expect(icons).toBeHidden();
  await expect(page.getByRole("dialog", { name: "Categories" })).toBeVisible();
});

test.describe("Categories page (spec 4.1)", () => {
  test("the sidebar heading opens it", async ({ page, isMobile }) => {
    test.skip(isMobile, "The sidebar is desktop only");
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: "4 Categories" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "4 Categories" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  test("it has search, sort, Show empty, pinned and its own tree", async ({ page }) => {
    await page.goto("/categories");
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    const scan = await new AxeBuilder({ page }).analyze();
    expect(scan.violations.map((v) => v.id)).toEqual([]);

    // Travel is pinned and empty: it shows under Pinned, with its pin, but the
    // tree hides it until Show empty is on.
    const pinned = page.getByRole("list", { name: "Pinned categories" }).last();
    await expect(pinned.getByRole("link", { name: /Travel/ })).toContainText("0");
    await expect(pinned.getByRole("img", { name: "Pinned" })).toBeVisible();
    const tree = page.getByRole("list", { name: "All categories" });
    await expect(tree.getByRole("link")).toHaveText([/Food/, /Homelab/]);
    await page.getByRole("switch", { name: "Show empty" }).click();
    await expect(tree.getByRole("link")).toHaveText([/Food/, /Homelab/, /Travel/]);

    // Recent: the last test category listed was used most recently.
    await page.getByRole("radio", { name: "Recent" }).click();
    await expect(tree.getByRole("link")).toHaveText([/Travel/, /Homelab/, /Food/]);
    await page.getByRole("radio", { name: "A–Z" }).click();

    // Branches open here separately from the sidebar's.
    await tree.getByRole("button", { name: "Expand Food" }).click();
    await expect(tree.getByRole("link", { name: /Bread/ })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("shoebox.sidebar-open"))).toBeNull();

    // Search lists matches with their path, and right-click opens the menu.
    await page.getByRole("textbox", { name: "Find a category" }).fill("bre");
    const found = page.getByRole("list", { name: "Found categories" });
    await expect(found.getByRole("link")).toHaveText([/Food › Bread/]);
    await found.getByRole("link", { name: /Bread/ }).click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: "Move to…" })).toBeVisible();
    await page.keyboard.press("Escape");

    await found.getByRole("link", { name: /Bread/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Bread" })).toBeVisible();
  });
});

// One pattern everywhere (the owner, 2026-12-21): while a list loads, only the
// list fades; the heading at the top stays outside the busy part.
for (const [from, heading, go] of [
  ["/categories", "Categories", /Homelab/],
  ["/trash", "Trash", /^Library/],
] as const)
  test(`on ${heading}, only the list fades while the next page loads`, async ({ page }) => {
    await page.goto(from);
    let release = () => {};
    const held = new Promise<void>((r) => (release = r));
    await page.route("**/*", async (route) => {
      if (route.request().headers()["rsc"]) await held;
      await route.continue();
    });
    await page.getByRole("link", { name: go }).locator("visible=true").first().click();
    const busy = page.locator('[aria-busy="true"]');
    await expect(busy).toHaveCount(1);
    await expect(busy.getByRole("heading", { level: 1 })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    release();
    await expect(busy).toHaveCount(0);
  });
