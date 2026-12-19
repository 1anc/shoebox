import { expect, test, type Page } from "@playwright/test";

// On a phone, swiping sideways in an open bookmark changes its tab (spec 6.1).
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

/** A thumb dragging across the middle of the screen, the way a phone sends it. */
async function swipe(page: Page, to: "left" | "right", y = 400) {
  const cdp = await page.context().newCDPSession(page);
  const width = page.viewportSize()!.width;
  const [from, end] = to === "left" ? [width * 0.8, width * 0.15] : [width * 0.2, width * 0.85];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from, y }] });
  const steps = 16;
  for (let i = 1; i <= steps; i++) {
    const x = from + ((end - from) * i) / steps;
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

test.describe("swiping between a bookmark's tabs", () => {
  test.skip(({ isMobile }) => !isMobile, "Swiping is for touch screens");

  test("swipe left and right moves between Page, Reader, Saved copy and Details", async ({
    page,
  }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    const selected = (name: string) => panel.getByRole("tab", { name, selected: true });
    await expect(selected("Page")).toBeVisible();

    await swipe(page, "left");
    await expect(selected("Reader")).toBeVisible();
    await swipe(page, "left");
    await expect(selected("Saved copy")).toBeVisible();
    await swipe(page, "left");
    await expect(selected("Details")).toBeVisible();
    // Details is the last tab: a further swipe stays there.
    await swipe(page, "left");
    await expect(selected("Details")).toBeVisible();

    await swipe(page, "right");
    await expect(selected("Saved copy")).toBeVisible();
    // The swiped-to tab is kept in the address, so a reload keeps it (Issue #86).
    await expect(page).toHaveURL(/view=copy/);
    await page.reload();
    await expect(selected("Saved copy")).toBeVisible();
  });

  test("a swipe that starts on the live page in the Page tab works too", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /Sleep spindles/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel.locator("iframe")).toBeVisible();
    const frame = (await panel.locator("iframe").boundingBox())!;
    await swipe(page, "left", frame.y + frame.height / 2);
    await expect(panel.getByRole("tab", { name: "Reader", selected: true })).toBeVisible();
  });

  test("tapping a tab still works, and shows that tab's content", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: /sourdough starter/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    await expect(panel.getByRole("tab", { name: /Details/, selected: true })).toBeVisible();
    await expect(panel.getByRole("tabpanel", { name: /Details/ })).toBeInViewport();
  });
});
