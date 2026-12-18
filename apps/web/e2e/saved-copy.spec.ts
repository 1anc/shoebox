import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The Saved copy tab (spec 6.1, 8.3) on the made-up test library, which has no
// database: every copy there is still on its way. Opening a real copy is
// checked on the preview against staging (preview-check/snapshots.check.ts).
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

test("Saved copy sits between Reader and Details and says when a copy is coming", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /sourdough starter/ }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await expect(panel.getByRole("tab")).toHaveText(["Page", "Reader", "Saved copy", /Details/]);
  await panel.getByRole("tab", { name: "Saved copy" }).click();
  await expect(panel.getByText("The saved copy is on its way")).toBeVisible();
  const results = await new AxeBuilder({ page }).include("section[aria-label=Bookmark]").analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

test("a site that can't be shown offers its saved copy", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Quiet cafés/ }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("button", { name: "Saved copy" }).click();
  await expect(panel.getByRole("tab", { name: "Saved copy", selected: true })).toBeVisible();
});

test("a text note has no Saved copy tab", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /Gift ideas/ }).click();
  await expect(page.getByRole("region", { name: "Bookmark" }).getByRole("tab")).toHaveCount(0);
});
