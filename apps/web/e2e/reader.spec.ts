import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The Reader tab on the made-up test library (test-library.ts) and its
// Reader text (reader-test-docs.ts). Never load real sites in tests.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

test("Reader shows the article in plain blocks, with Aa (VIEW-2)", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /sourdough starter/ }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  // Tabs in spec order; a bookmark still opens on Page.
  await expect(panel.getByRole("tab")).toHaveText(["Page", "Reader", "Saved copy", /Details/]);
  await expect(panel.getByRole("tab", { name: "Page", selected: true })).toBeVisible();

  await panel.getByRole("tab", { name: "Reader" }).click();
  const article = panel.getByRole("article");
  await expect(article.getByRole("heading", { level: 1 })).toHaveText(/sourdough starter alive/);
  await expect(article).toContainText("theperfectloaf.com");
  await expect(article).toContainText("3 min read");
  await expect(article.getByRole("heading", { name: "The weekly routine" })).toBeVisible();
  await expect(article.getByText("Feed it once a week")).toHaveJSProperty("tagName", "STRONG");
  await expect(article.getByRole("link", { name: "flour guide" })).toHaveAttribute(
    "href",
    "https://www.theperfectloaf.com/flour",
  );
  await expect(article.getByRole("listitem")).toHaveCount(3);

  await expect(article).toHaveClass(/type-reader(\s|$)/);
  await panel.getByRole("button", { name: "Text size" }).click();
  await page.getByRole("radio", { name: "Large" }).click();
  await expect(article).toHaveClass(/type-reader-l/);
  // The choice is kept on this device. A reload keeps the bookmark open on Reader (Issue #86).
  await page.reload();
  await expect(page.getByRole("tab", { name: "Reader", selected: true })).toBeVisible();
  await expect(page.getByRole("article")).toHaveClass(/type-reader-l/);

  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

test("a page with no article says so", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Sleep spindles/ }).click();
  await page.getByRole("tab", { name: "Reader" }).click();
  await expect(page.getByText("No Reader text for this page")).toBeVisible();
});
