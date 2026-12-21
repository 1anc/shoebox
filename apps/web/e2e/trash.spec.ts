import { expect, test, type Page } from "@playwright/test";
import { SLOW, slowServer } from "./support/instant";

// The Trash screen (spec 4.5) on the made-up test library. Each test gets its
// own `shoebox-test` cookie, so its changes are invisible to other tests.

test.beforeEach(async ({ page, context }, info) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
  await context.addCookies([
    { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
  ]);
});

async function moveToTrash(page: Page, title: RegExp) {
  await page.goto("/");
  await page.getByRole("list", { name: "Bookmarks" }).getByRole("button", { name: title }).click();
  await page
    .getByRole("region", { name: "Bookmark" })
    .getByRole("button", { name: "More" })
    .click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await expect(page.getByRole("status")).toContainText("Moved to Trash");
}

const trash = (page: Page) => page.getByRole("list", { name: "In Trash" });

test("an empty Trash says so", async ({ page }) => {
  await page.goto("/trash");
  await expect(page.getByRole("heading", { level: 1, name: "Trash" })).toBeVisible();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  await expect(page.getByRole("button", { name: "Empty Trash" })).toHaveCount(0);
});

test("Restore brings a bookmark back to the Library, with Undo", async ({ page }) => {
  await moveToTrash(page, /hip mobility/);
  await page.goto("/trash");
  await expect(trash(page)).toContainText("10-minute hip mobility routine");
  await trash(page).getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("status")).toContainText("Restored “10-minute hip mobility routine”");
  await expect(page.getByText("Trash is empty")).toBeVisible();
  // Undo puts it back in Trash.
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(trash(page)).toContainText("10-minute hip mobility routine");
  await trash(page).getByRole("button", { name: "Restore" }).click();
  await page.goto("/");
  await expect(page.getByRole("button", { name: /hip mobility/ })).toBeVisible();
});

test("Delete forever waits for its Undo notice, then removes the bookmark", async ({ page }) => {
  await page.clock.install();
  await moveToTrash(page, /hip mobility/);
  await page.goto("/trash");
  await trash(page)
    .getByRole("button", { name: /More for 10-minute/ })
    .click();
  await page.getByRole("menuitem", { name: "Delete forever" }).click();
  await expect(page.getByRole("status")).toContainText("Deleted forever");
  await expect(page.getByText("Trash is empty")).toBeVisible();
  // Undo: it's still there.
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(trash(page)).toContainText("10-minute hip mobility routine");
  // Again, and let the notice run out: now it's gone for good.
  await trash(page)
    .getByRole("button", { name: /More for 10-minute/ })
    .click();
  await page.getByRole("menuitem", { name: "Delete forever" }).click();
  await page.clock.fastForward(16_000);
  await expect(page.getByRole("status")).not.toContainText("Deleted forever");
  await expect(async () => {
    await page.reload();
    await expect(page.getByText("Trash is empty")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.goto("/");
  await expect(page.getByRole("button", { name: /hip mobility/ })).toHaveCount(0);
});

test("Empty Trash asks once, offers Undo, then removes everything in Trash", async ({ page }) => {
  await page.clock.install();
  await moveToTrash(page, /hip mobility/);
  await moveToTrash(page, /Quiet cafés/);
  await page.goto("/trash");
  await expect(page.getByText("2 items, newest first")).toBeVisible();
  await page.getByRole("button", { name: "Empty Trash" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete 2 items forever?" });
  await dialog.getByRole("button", { name: "Empty Trash" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Trash is empty")).toBeVisible();
  // Undo: both are back.
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("2 items, newest first")).toBeVisible();
  // Again, and let the notice run out: now Trash is empty for good.
  await page.getByRole("button", { name: "Empty Trash" }).click();
  await dialog.getByRole("button", { name: "Empty Trash" }).click();
  await page.clock.fastForward(16_000);
  await expect(page.getByRole("status")).not.toContainText("Trash emptied");
  await expect(async () => {
    await page.reload();
    await expect(page.getByText("Trash is empty")).toBeVisible({ timeout: 1000 });
  }).toPass();
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Quiet cafés/ })).toHaveCount(0);
});

// Issue 113: a reload while Empty Trash was still being saved loaded the
// Trash count from before it, and moving around the app kept that count.
test("reloading while Empty Trash is still saving asks first, so the Trash count stays right", async ({
  page,
}) => {
  await page.clock.install();
  await moveToTrash(page, /hip mobility/);
  await page.goto("/trash");
  await expect(page.getByText("1 item, newest first")).toBeVisible();
  await slowServer(page);
  await page.getByRole("button", { name: "Empty Trash" }).click();
  await page
    .getByRole("dialog", { name: "Delete 1 item forever?" })
    .getByRole("button", { name: "Empty Trash" })
    .click();
  // The notice runs out, so the delete is sent; the server takes 3 seconds.
  await page.clock.fastForward(16_000);
  await expect(page.getByRole("status")).not.toContainText("Trash emptied");
  // Reloading now asks "Leave page?"; staying lets the delete finish.
  let asked = false;
  page.once("dialog", (d) => {
    asked = d.type() === "beforeunload";
    void d.dismiss();
  });
  await page.reload({ timeout: 2000 }).catch(() => {});
  await page.waitForTimeout(SLOW + 1000);
  await page
    .getByRole("link", { name: /^Library/ })
    .first()
    .click();
  await page.getByRole("button", { name: "More for the Library" }).click();
  await expect(page.getByRole("menuitem", { name: /Trash/ })).toContainText("0");
  expect(asked).toBe(true);
});

test("Trash passes the accessibility scan", async ({ page }) => {
  const { default: AxeBuilder } = await import("@axe-core/playwright");
  await moveToTrash(page, /hip mobility/);
  await page.goto("/trash");
  await expect(trash(page)).toBeVisible();
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});
