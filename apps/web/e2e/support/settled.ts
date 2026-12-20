import type { Page } from "@playwright/test";

/**
 * Waits until every animation on the page has finished, such as a dialog
 * fading in. Run it before an accessibility scan: while a dialog is still
 * fading in its text is half-transparent, so the scan can report low colour
 * contrast that isn't there once it has opened (issues #47 and #51).
 */
export async function waitForAnimations(page: Page) {
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)));
  });
}
