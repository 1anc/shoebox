import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The phone's bottom tab bar (spec 1b), on the made-up test library
// (app/library/test-library.ts). Never load real sites in tests.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

test.describe("phone tab bar (spec 1b)", () => {
  test.skip(({ isMobile }) => !isMobile, "The tab bar is phone only");

  test("shows Library, Categories and Review, and moves between them", async ({ page }) => {
    await page.goto("/");
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    // Rediscover and Insights appear with their features.
    await expect(tabs.getByRole("link")).toHaveText(["Library", "Categories", /Review$/]);
    await expect(tabs.getByRole("link", { name: "Library" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await tabs.getByRole("link", { name: "Categories" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    await expect(tabs.getByRole("link", { name: "Categories" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await tabs.getByRole("link", { name: "Library" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  });

  test("the Categories tab is fetched ahead, so a tap doesn't wait for the server", async ({
    page,
  }) => {
    const isCategories = (url: string) => new URL(url).pathname === "/categories";
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    // From here on, any request for the Categories page would mean a wait.
    const asked: string[] = [];
    page.on("request", (r) => {
      if (isCategories(r.url())) asked.push(r.url());
    });
    await page
      .getByRole("navigation", { name: "Tabs" })
      .getByRole("link", { name: "Categories" })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    expect(asked).toEqual([]);
  });

  test("the Categories tab opens at once even when the server is slow", async ({ page }) => {
    // Every server answer for the Categories page takes 5 seconds.
    await page.route(
      (url) => url.pathname === "/categories",
      async (route) => {
        await new Promise((done) => setTimeout(done, 5_000));
        await route.continue();
      },
    );
    await page.goto("/");
    await page
      .getByRole("navigation", { name: "Tabs" })
      .getByRole("link", { name: "Categories" })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible({
      timeout: 1_000,
    });
    await expect(page.getByRole("list", { name: "All categories" })).toContainText("Food");
  });

  test("a category opened from Categories stays in that tab, and Back returns to the tree", async ({
    page,
  }) => {
    await page.goto("/categories");
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    await page.getByRole("button", { name: "Expand Food" }).click();
    await page
      .getByRole("list", { name: "All categories" })
      .getByRole("link", { name: /Bread/ })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Bread" })).toBeVisible();
    await expect(page.getByRole("button", { name: /sourdough starter/ })).toBeVisible();
    await expect(tabs.getByRole("link", { name: "Categories" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("link", { name: "Back to the Library" })).toBeHidden();
    await page.getByRole("link", { name: "Back to Categories" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
    // The tree is as the owner left it: Food still open.
    await expect(page.getByRole("button", { name: "Collapse Food" })).toBeVisible();
  });

  test("Back keeps the Categories page's sort and Show empty", async ({ page }) => {
    await page.goto("/categories");
    await page.getByRole("switch", { name: "Show empty" }).click();
    await page.getByRole("radio", { name: "Most used" }).click();
    const tree = page.getByRole("list", { name: "All categories" });
    // Travel is empty, so it shows only with Show empty. (Other tests move
    // Homelab to Trash for a moment, so it isn't used here.)
    await tree.getByRole("link", { name: /Travel/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Travel" })).toBeVisible();
    await page.getByRole("link", { name: "Back to Categories" }).click();
    await expect(page.getByRole("switch", { name: "Show empty" })).toBeChecked();
    await expect(page.getByRole("radio", { name: "Most used" })).toBeChecked();
    await expect(tree.getByRole("link", { name: /Travel/ })).toBeVisible();
  });

  test("Back to Categories works when the category was opened directly", async ({ page }) => {
    await page.goto("/c/bread");
    await page.getByRole("link", { name: "Back to Categories" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Categories" })).toBeVisible();
  });

  test("/inbox belongs to Library", async ({ page }) => {
    await page.goto("/inbox");
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    await expect(tabs.getByRole("link", { name: "Library" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.getByRole("link", { name: "Back to the Library" })).toBeVisible();
  });

  // Favorites and Archive are the Library with a filter on, and Trash opens
  // from the Library's ⋯ menu, so all three show under the Library tab.
  for (const path of ["/favorites", "/archive", "/?favorite=1", "/trash"])
    test(`${path} shows under Library`, async ({ page }) => {
      await page.goto(path);
      const tabs = page.getByRole("navigation", { name: "Tabs" });
      await expect(tabs.getByRole("link", { name: "Library" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });

  test("the bookmark screen keeps the tab bar, and a tab closes it", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel).toBeVisible();
    const tabs = page.getByRole("navigation", { name: "Tabs" });
    await expect(tabs).toBeVisible();
    await tabs.getByRole("link", { name: "Library" }).click();
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
  });

  test("+ New and the last bookmark stay clear of the tab bar", async ({ page }) => {
    await page.goto("/");
    const bar = (await page.getByRole("navigation", { name: "Tabs" }).boundingBox())!;
    const plus = (await page
      .getByRole("button", { name: "New: save a link or write a note" })
      .boundingBox())!;
    expect(plus.y + plus.height).toBeLessThanOrEqual(bar.y);
    const rows = page.getByRole("list", { name: "Bookmarks" }).getByRole("listitem");
    await rows.last().scrollIntoViewIfNeeded();
    await page.mouse.wheel(0, 10_000);
    await expect(async () => {
      const last = (await rows.last().boundingBox())!;
      expect(last.y + last.height).toBeLessThanOrEqual(bar.y);
    }).toPass();
  });

  test("the Undo notice sits above the tab bar", async ({ page }) => {
    await page.goto("/categories");
    await page.getByRole("switch", { name: "Show empty" }).click();
    await page
      .getByRole("list", { name: "All categories" })
      .getByRole("link", { name: /Travel/ })
      .click();
    await page.getByRole("button", { name: "More for Travel" }).click();
    await page.getByRole("menuitem", { name: "Rename…" }).click();
    const dialog = page.getByRole("dialog", { name: "Rename category" });
    await dialog.getByRole("textbox", { name: "Name" }).fill("Trips");
    await dialog.getByRole("button", { name: "Rename" }).click();
    const notice = page.getByRole("status").filter({ hasText: "Renamed" });
    await expect(notice).toBeVisible();
    const bar = (await page.getByRole("navigation", { name: "Tabs" }).boundingBox())!;
    const box = (await notice.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
    await notice.getByRole("button", { name: "Undo" }).click();
  });

  test("passes the accessibility scan, light and dark", async ({ page }) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/categories");
      const results = await new AxeBuilder({ page }).include('nav[aria-label="Tabs"]').analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
    }
  });
});
