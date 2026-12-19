import { expect, test } from "@playwright/test";

// Issue #64: on the phone an open bookmark covers the list, so the phone's
// Back button must close it, not leave the app.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

test.describe("Back on an open bookmark", () => {
  test.skip(({ isMobile }) => !isMobile, "On desktop the bookmark sits beside the list");

  test("Back closes the bookmark and shows the list, without leaving the page", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel).toBeVisible();
    await page.evaluate(() => ((window as unknown as { stayed: boolean }).stayed = true));
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page.getByRole("button", { name: /sourdough starter/ })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { stayed?: boolean }).stayed)).toBe(
      true,
    );
    await expect(page).toHaveURL("/");
  });

  test("the app asks the page first: shoeboxBack() closes the bookmark", async ({ page }) => {
    await page.goto("/");
    const back = () =>
      page.evaluate(() => (window as unknown as { shoeboxBack?: () => boolean }).shoeboxBack?.());
    // Nothing open: the app does its own Back (leaves the app).
    await expect.poll(back).toBe(false);
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel).toBeVisible();
    expect(await back()).toBe(true);
    await expect(panel).toHaveCount(0);
  });

  test("× closes it too, and Back afterwards doesn't reopen it", async ({ page }) => {
    await page.goto("/favorites");
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("button", { name: "Close" }).click();
    await expect(panel).toHaveCount(0);
    // × took the bookmark's own step off the history, so Back goes where it
    // would have gone before the bookmark was opened.
    await page.goBack();
    await expect(page).toHaveURL("/favorites");
    await expect(panel).toHaveCount(0);
  });
});
