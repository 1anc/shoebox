import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { waitForAnimations } from "./support/settled";

// Red buttons sit apart from the others (design decision 2026-12-19,
// 010-general-look-and-feel). On a screen: red on the left, positive buttons on
// the right. In a confirm dialog: Cancel at the left edge, red at the right
// edge, in one row on desktop and phone alike. Runs on the made-up test library.

test.beforeEach(async ({ page, context }, info) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
  await context.addCookies([
    { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
  ]);
});

/** `left` and `right` share a row, `left` comes first, with clear space between. */
async function expectApart(left: Locator, right: Locator) {
  // A dialog slides in, so measure once it has stopped (Issue #100: the
  // buttons were once measured 9 px apart mid-animation).
  await expect(left).toBeVisible();
  await expect(right).toBeVisible();
  await waitForAnimations(left.page());
  const a = await left.boundingBox();
  const b = await right.boundingBox();
  if (!a || !b) throw new Error("button not on screen");
  expect(Math.abs(a.y + a.height / 2 - (b.y + b.height / 2))).toBeLessThan(4);
  expect(b.x - (a.x + a.width)).toBeGreaterThanOrEqual(24);
}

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

test("Empty Trash asks with Cancel on the left and the red button on the right", async ({
  page,
}) => {
  await moveToTrash(page, /hip mobility/);
  await page.goto("/trash");
  await page.getByRole("button", { name: "Empty Trash" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete 1 item forever?" });
  await expectApart(
    dialog.getByRole("button", { name: "Cancel" }),
    dialog.getByRole("button", { name: "Empty Trash" }),
  );
});

test("moving a category to Trash asks the same way", async ({ page, isMobile }) => {
  test.skip(isMobile, "The sidebar is desktop only");
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: /Homelab/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
  const dialog = page.getByRole("dialog", { name: "Move “Homelab” to Trash?" });
  await expectApart(
    dialog.getByRole("button", { name: "Cancel" }),
    dialog.getByRole("button", { name: "Move to Trash" }),
  );
});

test("after an import, Undo is on the left, away from Open the library", async ({ page }) => {
  const sample = fileURLToPath(
    new URL("../../../tests/fixtures/raindrop/raindrop-sample.csv", import.meta.url),
  );
  await page.goto("/import");
  await page.getByLabel("Raindrop export file").setInputFiles(sample);
  await page
    .getByRole("region", { name: "Dry run" })
    .getByRole("button", { name: /^Import/ })
    .click();
  const done = page.getByRole("region", { name: "Import finished" });
  const undo = done.getByRole("button", { name: "Undo this import" });
  await expectApart(undo, done.getByRole("link", { name: "Open the library" }));

  await undo.click();
  const dialog = page.getByRole("dialog", { name: "Undo this import?" });
  await expectApart(
    dialog.getByRole("button", { name: "Keep it" }),
    dialog.getByRole("button", { name: "Undo import" }),
  );
});
