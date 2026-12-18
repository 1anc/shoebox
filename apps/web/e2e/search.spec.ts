import { expect, test } from "@playwright/test";

// Runs on the made-up test library (no Supabase in browser tests). The real search
// (full text, prefixes, privacy) is checked in supabase/tests/privacy.sql.

test("typing in the search box narrows the list, and × brings everything back", async ({
  page,
}) => {
  await page.goto("/");
  const search = page.getByRole("textbox", { name: "Search the library" });
  await search.fill("sourdough");
  await expect(page).toHaveURL(/\?q=sourdough/);
  await expect(page.getByText("1 bookmark for “sourdough”")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByText("6 bookmarks")).toBeVisible();
});

test("a search with no results says so", async ({ page }) => {
  await page.goto("/?q=zzzz");
  await expect(page.getByText("Nothing found", { exact: true })).toBeVisible();
});

test("the search box shows a spinner until the results arrive", async ({ page }) => {
  await page.goto("/");
  // Slow down the server's answer, so the spinner can be seen.
  await page.route(/\?q=bread/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 800));
    await route.continue();
  });
  await page.getByRole("textbox", { name: "Search the library" }).fill("bread");
  const spinner = page.getByRole("img", { name: "Searching" });
  await expect(spinner).toBeVisible();
  await expect(page.getByText(/for “bread”/)).toBeVisible();
  await expect(spinner).toHaveCount(0);
});

test("the list narrows at once, before the server answers", async ({ page }) => {
  await page.goto("/");
  // Hold back the server's answer, so only the on-screen filter can narrow the list.
  await page.route(/\?q=sourdough/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route.continue();
  });
  await page.getByRole("textbox", { name: "Search the library" }).fill("sourdough");
  await expect(page.getByRole("img", { name: "Searching" })).toBeVisible();
  await expect(page.getByText("1 bookmark for “sourdough”")).toBeVisible();
  await expect(page.getByRole("button", { name: /sourdough starter/ })).toBeVisible();
  await expect(page.getByRole("img", { name: "Searching" })).toBeVisible();
});
