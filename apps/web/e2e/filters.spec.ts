import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Runs on the made-up test library (no Supabase in browser tests): 6 bookmarks,
// 3 articles, 1 Reddit post in r/homelab, 1 note, 1 YouTube video; 2 have notes.
// The real filtering and counting is checked in supabase/tests/filters.sql and
// on a preview against staging (preview-check/filters.check.ts).

test("the Filters panel shows counts, and a choice filters the list at once (FILT-1, FILT-2)", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByText("6 bookmarks")).toBeVisible();
  await page
    .getByRole("toolbar", { name: "Filters" })
    .getByRole("button", { name: "Filters" })
    .click();
  const panel = page.getByRole("dialog", { name: "Filters" });
  // Every option shows how many bookmarks it gives (FILT-2).
  const articles = panel.getByRole("button", { name: /Articles/ });
  await expect(articles).toContainText("3");
  await expect(panel.getByRole("button", { name: /Videos/ })).toContainText("1");
  await expect(panel.getByRole("button", { name: /PDFs/ })).toContainText("0");
  await expect(panel.getByText("Show 6 bookmarks")).toBeVisible();

  const scan = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(scan.violations).toEqual([]);

  await articles.click();
  await expect(page).toHaveURL(/type=article/);
  await expect(panel.getByText("Show 3 bookmarks")).toBeVisible();
  await expect(articles).toHaveAttribute("aria-pressed", "true");
  // Other options now count inside the chosen ones.
  await expect(panel.getByRole("switch", { name: "Has notes" })).toBeVisible();
  await panel.getByRole("switch", { name: "Has notes" }).click();
  await expect(panel.getByText("Show 1 bookmark")).toBeVisible();
  await panel.getByText("Show 1 bookmark").click();
  await expect(page.getByText("1 bookmark", { exact: true })).toBeVisible();

  // Each filter is a chip under the search box; tapping one removes it.
  const row = page.getByRole("toolbar", { name: "Filters" });
  await expect(row.getByRole("button", { name: "Filters, 2 on" })).toBeVisible();
  await row.getByRole("button", { name: "Remove filter Has notes" }).click();
  await expect(page.getByText("3 bookmarks")).toBeVisible();
  await row.getByRole("button", { name: "Clear all" }).click();
  await expect(page.getByText("6 bookmarks")).toBeVisible();
  await expect(page).not.toHaveURL(/type=/);
});

test("a filter survives a reload and works with search words", async ({ page }) => {
  await page.goto("/?type=article&q=sourdough");
  await expect(page.getByText("1 bookmark for “sourdough”, best match first")).toBeVisible();
  await expect(
    page
      .getByRole("toolbar", { name: "Filters" })
      .getByRole("button", { name: "Remove filter Articles" }),
  ).toBeVisible();
  // Changing the words keeps the filter.
  await page.getByRole("textbox", { name: "Search the library" }).fill("cafes");
  await expect(page).toHaveURL(/type=article/);
  await expect(page).toHaveURL(/q=cafes/);
});

test("typing r/Name turns into a subreddit chip (spec 5.2)", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search the library" });
  await search.pressSequentially("r/homelab ");
  const row = page.getByRole("toolbar", { name: "Filters" });
  await expect(row.getByRole("button", { name: "Remove filter r/homelab" })).toBeVisible();
  await expect(search).toHaveValue("");
  await expect(page.getByText("1 bookmark", { exact: true })).toBeVisible();
});

test("a typed shortcut right after Clear all doesn't bring old filters back", async ({ page }) => {
  // Found by the preview check: the shortcut used the address from before Clear all.
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search the library" });
  const row = page.getByRole("toolbar", { name: "Filters" });
  await search.pressSequentially("r/homelab ");
  await expect(row.getByRole("button", { name: "Remove filter r/homelab" })).toBeVisible();
  await row.getByRole("button", { name: "Clear all" }).click();
  await search.pressSequentially("sourdough 2026 ");
  await expect(row.getByRole("button", { name: "Remove filter 2026" })).toBeVisible();
  await expect(page.getByText("1 bookmark for “sourdough”, best match first")).toBeVisible();
  await expect(row.getByRole("button", { name: "Remove filter r/homelab" })).toHaveCount(0);
});

test("clearing the search right after Clear all doesn't bring filters back", async ({ page }) => {
  // Found by the preview check: the search box wrote the address from before Clear all.
  await page.goto("/?q=sourdough&type=article");
  await expect(page.getByText("1 bookmark for “sourdough”, best match first")).toBeVisible();
  // Slow answers make the two changes overlap, as on a real network.
  await page.route(/_rsc=/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 600));
    await route.continue();
  });
  await page
    .getByRole("toolbar", { name: "Filters" })
    .getByRole("button", { name: "Clear all" })
    .click();
  await page.getByRole("textbox", { name: "Search the library" }).fill("");
  await expect(page.getByText("6 bookmarks")).toBeVisible();
  await expect(page).not.toHaveURL(/type=/);
  await expect(page).not.toHaveURL(/q=/);
});

test("filtering into nothing offers Clear all", async ({ page }) => {
  await page.goto("/?type=pdf");
  await expect(page.getByText("No bookmarks match these filters")).toBeVisible();
  await page.getByRole("button", { name: "Clear all filters" }).click();
  await expect(page.getByText("6 bookmarks")).toBeVisible();
});

test("Last opened is one of the sorts (spec 5.3)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sort: Newest" }).click();
  await page.getByRole("menuitemradio", { name: "Last opened" }).click();
  await expect(page).toHaveURL(/sort=opened/);
  await expect(page.getByRole("button", { name: "Sort: Last opened" })).toBeVisible();
});

test("Sort changes the order, and Random can shuffle again (spec 5.3)", async ({ page }) => {
  await page.goto("/");
  const titles = page.getByRole("list", { name: "Bookmarks" }).getByRole("button");
  await page.getByRole("button", { name: "Sort: Newest" }).click();
  await page.getByRole("menuitemradio", { name: "Title" }).click();
  await expect(page).toHaveURL(/sort=title/);
  await expect(page.getByRole("button", { name: "Sort: Title" })).toBeVisible();
  await expect(titles.first()).toContainText("10-minute hip mobility");
  await page.getByRole("button", { name: "Sort: Title" }).click();
  await page.getByRole("menuitemradio", { name: "Oldest" }).click();
  await expect(page).toHaveURL(/sort=oldest/);
  await page.getByRole("button", { name: "Sort: Oldest" }).click();
  await page.getByRole("menuitemradio", { name: "Random" }).click();
  await expect(page).toHaveURL(/sort=random&shuffle=/);
  await page.getByRole("button", { name: "Sort: Random" }).click();
  await expect(page.getByRole("menuitemradio", { name: "Shuffle again" })).toBeVisible();
});

test("other filters work with the Favorites and Archived filters", async ({ page }) => {
  // The test library's one favorite is an article.
  await page.goto("/?favorite=1&type=article");
  const list = page.getByRole("list", { name: "Bookmarks" });
  await expect(list.getByRole("button", { name: /sourdough starter/ })).toBeVisible();
  await page.goto("/?favorite=1&type=video");
  await expect(page.getByText("No bookmarks match these filters")).toBeVisible();

  // Archive is the Archived switch in the Filters panel, on for the old address.
  await page.goto("/archive");
  await page
    .getByRole("toolbar", { name: "Filters" })
    .getByRole("button", { name: /^Filters/ })
    .click();
  const panel = page.getByRole("dialog", { name: "Filters" });
  await expect(panel.getByRole("switch", { name: "Has notes" })).toBeVisible();
  await expect(panel.getByRole("switch", { name: "Archived" })).toBeChecked();
  await expect(panel.getByRole("switch", { name: "Favorites" })).not.toBeChecked();
});

test("the Archived filter alone, with nothing archived, says so in its own words", async ({
  page,
  context,
}, info) => {
  // A fresh test library of its own, with nothing archived.
  await context.addCookies([
    { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
  ]);
  await page.goto("/?archived=1");
  await expect(page.getByText("Nothing archived")).toBeVisible();
  await expect(page.getByText("No bookmarks match these filters")).toHaveCount(0);
});

test("Favorites is a quick filter, with a count in the panel", async ({ page }) => {
  await page.goto("/");
  const row = page.getByRole("toolbar", { name: "Filters" });
  await row.getByRole("button", { name: "Favorites", exact: true }).click();
  await expect(page).toHaveURL(/favorite=1/);
  await expect(row.getByRole("button", { name: "Remove filter Favorites" })).toBeVisible();
  await expect(page.getByText("1 bookmark", { exact: true })).toBeVisible();

  await row.getByRole("button", { name: "Filters, 1 on" }).click();
  const panel = page.getByRole("dialog", { name: "Filters" });
  await expect(panel.getByRole("switch", { name: "Favorites" })).toBeChecked();
  await expect(panel.getByText("Show 1 bookmark")).toBeVisible();

  // The old Favorites address is the same list, with the same chip on.
  await page.goto("/favorites");
  await expect(page).toHaveURL(/\/\?favorite=1$/);
  await expect(row.getByRole("button", { name: "Remove filter Favorites" })).toBeVisible();
});

test("the quick chips stay in the row, so several can be stacked", async ({ page }) => {
  await page.goto("/");
  const row = page.getByRole("toolbar", { name: "Filters" });
  await row.getByRole("button", { name: "Has notes", exact: true }).click();
  await expect(row.getByRole("button", { name: "Remove filter Has notes" })).toBeVisible();
  // The other quick chips are still there to add.
  await row.getByRole("button", { name: "Favorites", exact: true }).click();
  await expect(row.getByRole("button", { name: "Remove filter Favorites" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Reddit", exact: true })).toBeVisible();
  await expect(page).toHaveURL(/notes=1/);
  await expect(page).toHaveURL(/favorite=1/);
  // Taking one off keeps the other.
  await row.getByRole("button", { name: "Remove filter Has notes" }).click();
  await expect(page).not.toHaveURL(/notes=1/);
  await expect(row.getByRole("button", { name: "Remove filter Favorites" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Has notes", exact: true })).toBeVisible();
});

test("the filter chips sit a little below the search box", async ({ page }) => {
  await page.goto("/");
  const box = await page.getByRole("textbox", { name: "Search the library" }).boundingBox();
  const chip = await page
    .getByRole("toolbar", { name: "Filters" })
    .getByRole("button", { name: "Filters" })
    .boundingBox();
  expect(chip!.y - (box!.y + box!.height)).toBeGreaterThanOrEqual(8);
});

test("the Library remembers its sort on this device (spec 5.3)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sort: Newest" }).click();
  await page.getByRole("menuitemradio", { name: "Oldest" }).click();
  await expect(page).toHaveURL(/sort=oldest/);
  // Back with a plain address: the remembered sort applies.
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sort: Oldest" })).toBeVisible();
});

test("a search starts on Best match, and can be sorted another way (spec 5.3)", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search the library" });
  await search.fill("o");
  await expect(page).toHaveURL(/q=o/);
  await expect(page.getByText(/bookmarks for “o”, best match first/)).toBeVisible();
  await page.getByRole("button", { name: "Sort: Best match" }).click();
  await page.getByRole("menuitemradio", { name: "Title" }).click();
  await expect(page).toHaveURL(/sort=title/);
  await expect(page).toHaveURL(/q=o/);
  // The count stays; only "best match first" goes.
  await expect(page.getByText(/^\d+ bookmarks for “o”$/)).toBeVisible();
  const titles = page.getByRole("list", { name: "Bookmarks" }).getByRole("button");
  await expect(titles.first()).toContainText("10-minute hip mobility routine");

  // Ending the search brings back the Library's own sort.
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page).not.toHaveURL(/sort=/);
  await expect(page.getByRole("button", { name: "Sort: Newest" })).toBeVisible();
});

test("while a filter loads, only the list fades, and more filters can be picked", async ({
  page,
}) => {
  await page.goto("/");
  // Hold the server's answers back, as on a slow connection.
  let release = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/*", async (route) => {
    if (route.request().headers()["rsc"]) await held;
    await route.continue();
  });
  const row = page.getByRole("toolbar", { name: "Filters" });
  await row.getByRole("button", { name: "Has notes" }).click();
  const busy = page.locator('[aria-busy="true"]');
  await expect(busy.getByRole("list", { name: "Bookmarks" })).toBeVisible();
  // The title, search and filters are outside the fading part, at full strength.
  for (const top of [
    page.getByRole("heading", { level: 1, name: "Library" }),
    page.getByRole("textbox", { name: "Search the library" }),
    row,
  ]) {
    await expect(top).toBeVisible();
    // Not inside the busy area, and nothing around it is faded.
    expect(
      await top.evaluate((e) => {
        for (let a: Element | null = e; a; a = a.parentElement) {
          if (a.getAttribute("aria-busy") === "true") return "inside the busy area";
          if (getComputedStyle(a).opacity !== "1") return `faded: ${a.tagName}`;
        }
        return "full strength";
      }),
    ).toBe("full strength");
  }
  // A second filter can be picked straight away (the owner, 2026-12-21).
  await row.getByRole("button", { name: /^Filters/ }).click();
  await page
    .getByRole("dialog", { name: "Filters" })
    .getByRole("switch", { name: "Favorites" })
    .click();
  await page.keyboard.press("Escape");
  await expect(row.getByRole("button", { name: "Remove filter Has notes" })).toBeVisible();
  await expect(row.getByRole("button", { name: "Remove filter Favorites" })).toBeVisible();
  release();
  await expect(page).toHaveURL(/notes=1/);
  await expect(page).toHaveURL(/favorite=1/);
  await expect(busy).toHaveCount(0);
});

test("after Clear all, keyboard focus stays in the filter row, on Filters", async ({ page }) => {
  await page.goto("/?notes=1&favorite=1");
  const row = page.getByRole("toolbar", { name: "Filters" });
  await row.getByRole("button", { name: "Clear all" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).not.toHaveURL(/notes=1/);
  await expect(row.getByRole("button", { name: /^Filters/ })).toBeFocused();
});

test("on a phone the chips scroll sideways: a fade shows there's more, and a tapped chip slides into view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/?notes=1&type=reddit&cat=homelab&cat=bread");
  const row = page.getByRole("toolbar", { name: "Filters" });
  const fade = row.locator("xpath=following-sibling::div[1]");
  await expect(fade).toHaveAttribute("data-more", "true");
  // Needs details starts partly or wholly off screen; tapping it brings it all in.
  const needs = row.getByRole("button", { name: "Needs details" });
  await needs.scrollIntoViewIfNeeded();
  await needs.click();
  const on = row.getByRole("button", { name: "Remove filter Needs details" });
  await expect(on).toBeInViewport({ ratio: 1 });
  // At the end of the row the fade goes.
  await row.evaluate((e) => (e.scrollLeft = e.scrollWidth));
  await expect(fade).not.toHaveAttribute("data-more", "true");
  await expect(row.getByRole("button", { name: "Clear all" })).toBeInViewport({ ratio: 1 });
});
