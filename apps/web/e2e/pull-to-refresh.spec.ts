import { expect, test, type Page } from "@playwright/test";

// Pull to refresh and reloading on return (spec 1b), on the made-up test
// library (app/library/test-library.ts). Never load real sites in tests.
test.beforeEach(async ({ page }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
});

/** A finger pulls down from y=120 to `to` and, unless `hold`, lets go. */
async function pull(page: Page, to: number, hold = false) {
  await page.evaluate(
    async ({ to, hold }) => {
      const touch = (y: number) =>
        new Touch({ identifier: 1, target: document.body, clientX: 150, clientY: y });
      const send = (type: string, y: number, down: boolean) =>
        document.body.dispatchEvent(
          new TouchEvent(type, {
            touches: down ? [touch(y)] : [],
            changedTouches: [touch(y)],
            bubbles: true,
            cancelable: true,
          }),
        );
      send("touchstart", 120, true);
      for (let y = 140; y <= to; y += 20) {
        send("touchmove", y, true);
        await new Promise((r) => setTimeout(r, 16));
      }
      if (!hold) send("touchend", to, false);
    },
    { to, hold },
  );
}

/** Waits for the list to be fetched again from the server (a Next.js refresh). */
const isReload = (headers: Record<string, string>) =>
  headers["rsc"] === "1" && !headers["next-router-prefetch"];
const reload = (page: Page) => page.waitForRequest((r) => isReload(r.headers()));

test.describe("pull to refresh (spec 1b)", () => {
  test.skip(({ isMobile }) => !isMobile, "Pull to refresh is for touch screens");

  test("pulling past the mark reloads the list; a short pull doesn't", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
    await page.waitForLoadState("networkidle");

    let reloads = 0;
    page.on("request", (r) => {
      if (isReload(r.headers())) reloads += 1;
    });
    await pull(page, 160);
    await page.waitForTimeout(500);
    expect(reloads).toBe(0);

    const reloaded = reload(page);
    await pull(page, 320);
    await reloaded;
  });

  test("the list reloads when the Android app says a save arrived", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    let reloads = 0;
    page.on("request", (r) => {
      if (isReload(r.headers())) reloads += 1;
    });
    // Three saves arrive in quick succession: each one reloads the list.
    // (The list's own 3-second reload, while details load, can't explain three.)
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => window.dispatchEvent(new Event("shoebox:refresh")));
      await page.waitForTimeout(400);
    }
    expect(reloads).toBeGreaterThanOrEqual(3);
  });
});
