import type { Page } from "@playwright/test";

/**
 * Shared checks that every action feels instant (architecture pattern 14).
 * Use them in the test of every action: the change itself, its Undo notice,
 * and Undo putting things back (the owner, 2026-12-21).
 *
 *   await slowServer(page);
 *   await button.click();
 *   await expect(row).toHaveCount(0, AT_ONCE);
 */

/** How long the slowed-down test server takes for each change, in ms. */
export const SLOW = 3000;

/** The screen must have changed within half a second, long before the server answers. */
export const AT_ONCE = { timeout: 500 } as const;

/** Long enough for the slowed-down server to answer, for checks that come after it. */
export const AFTER_SERVER = { timeout: SLOW + 3000 } as const;

/**
 * Slows down every change on the test server (the `shoebox-slow` cookie), and
 * with `fail` makes it refuse (`shoebox-fail`), so a test can check the screen
 * changes at once and goes back after a refusal. Read by testServerMood in
 * app/library/test-library.ts; any server action that stores test changes
 * should call it.
 */
export async function slowServer(page: Page, { fail = false } = {}) {
  const url = "http://localhost:3100";
  await page
    .context()
    .addCookies([
      { name: "shoebox-slow", value: String(SLOW), url },
      ...(fail ? [{ name: "shoebox-fail", value: "1", url }] : []),
    ]);
}
