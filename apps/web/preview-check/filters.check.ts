import { join } from "node:path";
import { devices, expect, test, type Page } from "@playwright/test";
import { resetTestUser, seedBookmarks, seedCategories, signInPath } from "./test-user";

/**
 * Filters and sort on a real preview (Issue #13, spec 5.2 and 5.3), against
 * the staging database: the counts come from filter_counts and the list from
 * filter_bookmarks, which the browser tests (`pnpm test:e2e`) can't reach.
 */

const FOOD = "00000000-0000-4000-8000-0000000fa001";
const BREAD = "00000000-0000-4000-8000-0000000fa002";
const id = (n: number) => `00000000-0000-4000-8000-0000000fb00${n}`;
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

const count = (page: Page, n: number) =>
  expect(page.getByText(new RegExp(`^${n} bookmarks?$`))).toBeVisible();

async function seed() {
  const owner = await resetTestUser();
  await seedCategories(owner, [
    { id: FOOD, name: "Check Food", parent_id: null },
    { id: BREAD, name: "Check Bread", parent_id: FOOD },
  ]);
  await seedBookmarks(owner, [
    {
      id: id(1),
      url: "https://www.youtube.com/watch?v=rye",
      title: "Rye bread video",
      type: "video",
      site_name: "YouTube",
      saved_at: daysAgo(0.05),
      categories: [BREAD],
    },
    {
      id: id(2),
      url: "https://www.reddit.com/r/Breadit/comments/a/rye",
      title: "Rye loaf on Reddit",
      type: "reddit",
      site_name: "Reddit",
      note: "try this",
      saved_at: daysAgo(40),
      categories: [FOOD],
    },
    {
      id: id(3),
      url: "https://www.reddit.com/r/homelab/comments/b/rack",
      title: "Apple rack",
      type: "reddit",
      site_name: "Reddit",
      last_opened_at: daysAgo(1),
      saved_at: "2021-06-01T12:00:00Z",
    },
    {
      id: id(4),
      url: "https://blog.example/apple-pie",
      title: "Apple pie",
      type: "article",
      site_name: "Example Blog",
      description: "A flaky crust with cinnamon and a little lemon zest.",
      is_favorite: true,
      saved_at: "2021-03-01T12:00:00Z",
    },
    {
      id: id(5),
      url: "",
      title: "Zebra note",
      type: "note",
      site_name: "",
      last_opened_at: daysAgo(0.04),
      note: "my own words",
      saved_at: daysAgo(0.1),
    },
  ]);
}

test("filters and sort work on the preview", async ({ page }) => {
  await seed();
  await page.goto(await signInPath());
  await count(page, 5);
  const row = page.getByRole("toolbar", { name: "Filters" });
  const panel = page.getByRole("dialog", { name: "Filters" });

  await test.step("every option shows its count (FILT-2)", async () => {
    await row.getByRole("button", { name: "Filters" }).click();
    await expect(panel.getByRole("button", { name: /Reddit/ })).toContainText("2");
    await expect(panel.getByRole("button", { name: /Videos/ })).toContainText("1");
    await expect(panel.getByRole("button", { name: /PDFs/ })).toContainText("0");
    await expect(panel.getByRole("button", { name: /r\/homelab/ })).toContainText("1");
    await expect(panel.getByRole("button", { name: /Check Food/ })).toContainText("2");
    await expect(panel.getByText("Show 5 bookmarks")).toBeVisible();
    await shot(page, "filters-panel");
  });

  await test.step("a choice updates the list in about 300 ms (FILT-1)", async () => {
    const started = Date.now();
    await panel.getByRole("button", { name: /Reddit/ }).click();
    await expect(panel.getByText("Show 2 bookmarks")).toBeVisible();
    await count(page, 2);
    // Generous on a cold preview; the target is about 300 ms.
    expect(Date.now() - started).toBeLessThan(3000);
    // Inside Reddit, the other options count again.
    await expect(panel.getByRole("switch", { name: "Has notes" })).toBeVisible();
    await panel.getByRole("switch", { name: "Has notes" }).click();
    await expect(panel.getByText("Show 1 bookmark")).toBeVisible();
    await panel.getByText("Show 1 bookmark").click();
    await expect(page.getByRole("button", { name: /Rye loaf on Reddit/ })).toBeVisible();
    await shot(page, "filters-chips");
  });

  await test.step("chips remove filters, and Clear all clears them", async () => {
    await row.getByRole("button", { name: "Remove filter Has notes" }).click();
    await count(page, 2);
    await row.getByRole("button", { name: "Clear all" }).click();
    await count(page, 5);
  });

  await test.step("the Favorites quick filter shows only starred bookmarks", async () => {
    await row.getByRole("button", { name: "Favorites", exact: true }).click();
    await expect(row.getByRole("button", { name: "Remove filter Favorites" })).toBeVisible();
    await count(page, 1);
    await expect(page.getByRole("button", { name: /Apple pie/ })).toBeVisible();
    await row.getByRole("button", { name: "Clear all" }).click();
    await count(page, 5);
  });

  await test.step("typing r/Name and a year become chips", async () => {
    const search = page.getByRole("textbox", { name: "Search the library" });
    await search.pressSequentially("r/homelab ");
    await expect(row.getByRole("button", { name: "Remove filter r/homelab" })).toBeVisible();
    await count(page, 1);
    await row.getByRole("button", { name: "Clear all" }).click();
    await search.pressSequentially("apple 2021 ");
    await expect(row.getByRole("button", { name: "Remove filter 2021" })).toBeVisible();
    await expect(page.getByText(/^2 bookmarks for “apple”/)).toBeVisible();
    await row.getByRole("button", { name: "Clear all" }).click();
    await search.fill("");
    await count(page, 5);
  });

  await test.step("sort by title, oldest; a category remembers its sort (spec 5.3)", async () => {
    const titles = page.getByRole("list", { name: "Bookmarks" }).getByRole("button");
    await page.getByRole("button", { name: /^Sort:/ }).click();
    await page.getByRole("menuitemradio", { name: "Oldest" }).click();
    await expect(titles.first()).toContainText("Apple pie");
    await page.getByRole("button", { name: /^Sort:/ }).click();
    await page.getByRole("menuitemradio", { name: "Title" }).click();
    await expect(titles.first()).toContainText("Apple pie");
    await expect(titles.last()).toContainText("Zebra note");

    // Open Check Food, sort it by title, leave and come back: still by title.
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByRole("link", { name: /Check Food/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Check Food" })).toBeVisible();
    await count(page, 2);
    await page.getByRole("button", { name: /^Sort:/ }).click();
    await page.getByRole("menuitemradio", { name: "Oldest" }).click();
    await expect(titles.first()).toContainText("Rye loaf on Reddit");
    await nav.getByRole("link", { name: /Library/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
    await nav.getByRole("link", { name: /Check Food/ }).click();
    await expect(page.getByRole("button", { name: "Sort: Oldest" })).toBeVisible();
    await expect(titles.first()).toContainText("Rye loaf on Reddit");
  });

  await test.step("Last opened: most recently opened first (spec 5.3)", async () => {
    const titles = page.getByRole("list", { name: "Bookmarks" }).getByRole("button");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: /Library/ })
      .click();
    await expect(page.getByRole("heading", { level: 1, name: "Library" })).toBeVisible();
    await page.getByRole("button", { name: /^Sort:/ }).click();
    await page.getByRole("menuitemradio", { name: "Last opened" }).click();
    await expect(page).toHaveURL(/sort=opened/);
    await expect(titles.nth(0)).toContainText("Zebra note");
    await expect(titles.nth(1)).toContainText("Apple rack");
  });

  await test.step("a search starts on Best match and can be sorted (spec 5.3)", async () => {
    const titles = page.getByRole("list", { name: "Bookmarks" }).getByRole("button");
    await page.getByRole("textbox", { name: "Search the library" }).fill("apple");
    await expect(page.getByText("2 bookmarks for “apple”, best match first")).toBeVisible();
    await page.getByRole("button", { name: "Sort: Best match" }).click();
    await page.getByRole("menuitemradio", { name: "Oldest" }).click();
    await expect(page.getByText("2 bookmarks for “apple”", { exact: true })).toBeVisible();
    await expect(titles.nth(0)).toContainText("Apple pie");
    await page.getByRole("button", { name: /^Sort:/ }).click();
    await page.getByRole("menuitemradio", { name: "Newest" }).click();
    await expect(titles.nth(0)).toContainText("Apple rack");
    // Ending the search brings back the Library's own sort.
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(page.getByRole("button", { name: "Sort: Last opened" })).toBeVisible();
  });

  await test.step("a result shows why it matched; Details shows the description (spec 5.1, 6.1)", async () => {
    await page.getByRole("textbox", { name: "Search the library" }).fill("cinnamon");
    await expect(page.getByText("1 bookmark for “cinnamon”, best match first")).toBeVisible();
    const snippet = page.getByTestId("match-snippet");
    await expect(snippet).toContainText("In the description:");
    await expect(snippet.locator("mark")).toHaveText("cinnamon");
    await shot(page, "filters-match-snippet");
    await page.getByRole("button", { name: /Apple pie/ }).click();
    await page.getByRole("tab", { name: /Details/ }).click();
    await expect(page.getByTestId("details-description")).toHaveText(
      "A flaky crust with cinnamon and a little lemon zest.",
    );
  });
});

test("the Filters panel is a bottom sheet on a phone", async ({ browser }) => {
  await seed();
  const phone = await browser.newContext({ ...devices["Pixel 7"] });
  const page = await phone.newPage();
  await page.goto(await signInPath());
  await count(page, 5);
  await page
    .getByRole("toolbar", { name: "Filters" })
    .getByRole("button", { name: "Filters" })
    .click();
  const panel = page.getByRole("dialog", { name: "Filters" });
  await expect(panel.getByText("Show 5 bookmarks")).toBeVisible();
  await shot(page, "filters-phone");
  await phone.close();
});
