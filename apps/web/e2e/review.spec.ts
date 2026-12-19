import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Made-up suggestions (app/review/load.ts, testReview). The real database
// steps (approve creates the category, Undo) are in preview-check/review.check.ts.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

test("Review lists suggestions with their reasons, and approving shows Undo", async ({ page }) => {
  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  const list = page.getByRole("list", { name: "Suggestions" });
  await expect(list).toContainText("How to keep a levain alive");
  await expect(list).toContainText("Several sourdough saves");
  await expect(page.getByRole("button", { name: "Approve all 3" })).toBeVisible();

  await list.getByRole("button", { name: "Approve + new: Sourdough" }).click();
  const notice = page.getByRole("status").filter({ hasText: "Created “Sourdough”" });
  await expect(notice).toContainText("Created “Sourdough” and added the bookmark");
  await expect(list.getByRole("button", { name: "Approve + new: Sourdough" })).toHaveCount(0);
  await notice.getByRole("button", { name: "Undo" }).click();
  await expect(list.getByRole("button", { name: "Approve + new: Sourdough" })).toBeVisible();
});

test("skipping everything leaves Review all done", async ({ page }) => {
  await page.goto("/review");
  const list = page.getByRole("list", { name: "Suggestions" });
  for (const name of ["Food", "+ new: Sourdough", "Homelab"]) {
    await list.getByRole("button", { name: `Skip ${name}` }).click();
  }
  await expect(page.getByText("All reviewed")).toBeVisible();
});

test("the desktop sidebar shows Review with its count", async ({ page, isMobile }) => {
  test.skip(isMobile, "The sidebar is desktop only");
  await page.goto("/");
  const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /Review/ });
  await expect(link).toContainText("3");
  await link.click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(link).toHaveAttribute("aria-current", "page");
});

test("the phone's Review tab shows how many wait, and opens Review", async ({ page, isMobile }) => {
  test.skip(!isMobile, "The tab bar is phone only");
  await page.goto("/");
  const tab = page.getByRole("navigation", { name: "Tabs" }).getByRole("link", { name: /Review/ });
  await expect(tab).toContainText("3");
  await tab.click();
  await expect(page.getByRole("heading", { name: "Review" })).toBeVisible();
  await expect(tab).toHaveAttribute("aria-current", "page");
});

test("Review passes the accessibility scan", async ({ page }) => {
  await page.goto("/review");
  await expect(page.getByRole("list", { name: "Suggestions" })).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});
