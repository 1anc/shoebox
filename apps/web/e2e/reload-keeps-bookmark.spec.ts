import { expect, test } from "@playwright/test";

// Issue #86: reloading the page kept the list but closed the open bookmark,
// because the open bookmark wasn't part of the page address.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

const panelOf = (page: import("@playwright/test").Page) =>
  page.getByRole("region", { name: "Bookmark" });

test("a reload keeps the open bookmark, on the same tab", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /sourdough starter/ }).click();
  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  await expect(page).toHaveURL(/[?&]open=/);
  await panel.getByRole("tab", { name: "Details" }).click();
  await expect(page).toHaveURL(/[?&]view=details/);

  await page.reload();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText(/sourdough starter/i);
  await expect(panel.getByRole("tab", { name: "Details" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("opening another bookmark starts on Page again", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /sourdough starter/ }).click();
  await panelOf(page).getByRole("tab", { name: "Details" }).click();
  await expect(page).toHaveURL(/[?&]view=details/);
  if (test.info().project.name === "phone") await page.goBack();
  const rows = page.getByRole("list", { name: "Bookmarks" }).getByRole("listitem");
  await rows.nth(1).getByRole("button").first().click();
  await expect(panelOf(page).getByRole("tab", { name: "Page" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page).not.toHaveURL(/view=/);
});

test("closing the bookmark takes it out of the address", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /sourdough starter/ }).click();
  const panel = panelOf(page);
  await expect(page).toHaveURL(/[?&]open=/);
  await panel.getByRole("button", { name: "Close" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page).not.toHaveURL(/open=/);
  await page.reload();
  await expect(page.getByRole("button", { name: /sourdough starter/ })).toBeVisible();
  await expect(panel).toHaveCount(0);
});

test.describe("on the phone", () => {
  test.skip(({ isMobile }) => !isMobile, "On desktop Back keeps its usual meaning");

  test("after a reload, Back still closes the bookmark and stays in the app", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    await expect(page).toHaveURL(/[?&]open=/);
    await page.reload();
    const panel = panelOf(page);
    await expect(panel).toBeVisible();
    // The bookmark's own Back step is added once the page has started up
    // (use-back-closes.ts). Pressing Back before that leaves the app's page,
    // as on any web page that hasn't loaded yet (Issue #129).
    await page.waitForFunction(() => "shoeboxBookmark" in ((history.state as object) ?? {}));
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).toHaveURL("/");
  });
});

test.describe("on desktop", () => {
  test.skip(({ isMobile }) => !!isMobile, "The phone's filters sit behind a sheet");

  test("changing the sort keeps the bookmark open", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    await expect(page).toHaveURL(/[?&]open=/);
    await page.getByRole("button", { name: /^Sort/ }).click();
    await page.getByRole("menuitemradio", { name: "Oldest" }).click();
    await expect(page).toHaveURL(/sort=oldest/);
    await expect(page).toHaveURL(/[?&]open=/);
    await expect(panelOf(page)).toBeVisible();
  });
});
