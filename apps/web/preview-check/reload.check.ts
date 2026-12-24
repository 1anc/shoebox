import { join } from "node:path";
import { devices, expect, test, type Page } from "./diagnostics";
import { resetTestUser, signInPath } from "./test-user";

/**
 * A reload keeps the open bookmark and its tab (spec 6.1, Issue #86), on a
 * real preview with the staging database: on desktop, and on the phone,
 * where Back must still close the bookmark after the reload.
 */

const LINK = "https://example.com/shoebox-reload-check";

const shot = (page: Page, name: string) =>
  page.screenshot({ path: join(import.meta.dirname, "results/screens", `${name}.png`) });

async function saveAndOpen(page: Page) {
  // The sidebar's "+ New" on desktop, the floating one on the phone.
  await page.getByRole("button", { name: /^New/ }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New" });
  await dialog.getByRole("textbox", { name: "Link or note" }).fill(LINK);
  await dialog.getByRole("button", { name: "Save" }).click();
  // The save sheet stays open; its ⋯ menu's Open it opens the bookmark (on
  // the phone it covers the list).
  await dialog.getByRole("button", { name: "More" }).click({ timeout: 15_000 });
  await page.getByRole("menuitem", { name: "Open it" }).click();
  await expect(dialog).toBeHidden({ timeout: 15_000 });
  const panel = page.getByRole("region", { name: "Bookmark" });
  await expect(panel).toBeVisible({ timeout: 15_000 });
  await expect(page).toHaveURL(/[?&]open=/);
  return panel;
}

test("desktop: a reload keeps the open bookmark on its tab", async ({ page }) => {
  await resetTestUser();
  await page.goto(await signInPath());
  const panel = await saveAndOpen(page);
  await panel.getByRole("tab", { name: "Details" }).click();
  await expect(page).toHaveURL(/[?&]view=details/);

  await page.reload();
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("tab", { name: "Details", selected: true })).toBeVisible();
  await expect(panel).toContainText("example.com");
  await shot(page, "reload-desktop");
});

test("desktop: Back closes the open bookmark, keeps the filter, then leaves", async ({ page }) => {
  await resetTestUser();
  await page.goto(await signInPath());
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: /^Inbox/ }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await nav.getByRole("link", { name: /^Library/ }).click();
  await expect(page).toHaveURL(/\/$/);
  const panel = await saveAndOpen(page);

  // A real change, which refreshes the page behind it (Issue #148), then a filter.
  await panel.getByRole("button", { name: "Favorite" }).click();
  await page
    .getByRole("toolbar", { name: "Filters" })
    .getByRole("button", { name: "Favorites" })
    .click();
  await expect(page).toHaveURL(/favorite=1.*open=/);
  await expect(panel).toBeVisible();
  await page.waitForLoadState("networkidle");

  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/favorite=1$/);
  await shot(page, "back-desktop");
  await page.goBack();
  await expect(page).toHaveURL(/\/inbox$/);
});

test.describe("phone", () => {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = devices["Pixel 7"];
  test.use({ viewport, userAgent, deviceScaleFactor, isMobile, hasTouch });

  test("phone: a reload keeps the bookmark, and Back still closes it", async ({ page }) => {
    await resetTestUser();
    await page.goto(await signInPath());
    const panel = await saveAndOpen(page);

    await page.reload();
    await expect(panel).toBeVisible();
    await shot(page, "reload-phone");
    await page.goBack();
    await expect(panel).toHaveCount(0);
    await expect(page).not.toHaveURL(/open=/);
    await expect(page.getByRole("list", { name: "Bookmarks" })).toBeVisible();
  });
});
