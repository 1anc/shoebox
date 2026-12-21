import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { waitForAnimations } from "./support/settled";

// Browser tests run without Supabase, so Save pretends it worked and the save
// sheet shows made-up details and suggestions (save-sheet-actions.ts). The
// saving rules themselves (NAV-1) are tested in packages/core/tests/capture.test.ts.

async function openNew(page: import("@playwright/test").Page, { load = true } = {}) {
  if (load) await page.goto("/");
  const sidebarButton = page.getByRole("navigation", { name: "Main" }).getByRole("button", {
    name: "New",
  });
  if (await sidebarButton.isVisible()) await sidebarButton.click();
  else await page.getByRole("button", { name: "New: save a link or write a note" }).click();
  return page.getByRole("dialog", { name: "New" });
}

test('"+ New" opens one box for a link or a note', async ({ page }) => {
  const dialog = await openNew(page);
  const box = dialog.getByRole("textbox", { name: "Link or note" });
  await expect(box).toBeFocused();
  await expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled();
  await box.fill("https://example.com/sourdough");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Saved to library")).toBeVisible();
});

// Spec 2.1 and 4.4: after Save the box stays open as the save sheet, and the
// AI's suggestions sit in the Categories row. Press one to add it, × to skip.
test("the save sheet adds and skips suggested categories", async ({ page }) => {
  const dialog = await openNew(page);
  await dialog
    .getByRole("textbox", { name: "Link or note" })
    .fill("https://breadblog.example/levain");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("How to keep a levain alive through the winter")).toBeVisible();
  const row = dialog.getByRole("list", { name: "Categories" });
  await expect(row.getByRole("button", { name: "Add Food (suggested)" })).toBeVisible();
  await expect(
    row.getByRole("button", { name: "Add new category Sourdough (suggested)" }),
  ).toBeVisible();
  // Inbox only means "no category", so it is never a chip.
  await expect(row).not.toContainText("Inbox");

  await row.getByRole("button", { name: "Add Food (suggested)" }).click();
  await expect(row.getByRole("button", { name: "Remove Food" })).toBeVisible();
  await row.getByRole("button", { name: "Skip new category Sourdough" }).click();
  await expect(row).not.toContainText("Sourdough");

  await row.getByRole("button", { name: "Remove Food" }).click();
  await expect(row).not.toContainText("Food");

  // Open it and Move to Trash wait in the ⋯ menu, red last (the owner,
  // 2026-12-19): Done is the only button.
  await expect(dialog.getByRole("button", { name: "Move to Trash" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "More" }).click();
  const items = page.getByRole("menuitem");
  await expect(items).toHaveText(["Open it", "Move to Trash"]);
  await expect(items.last()).toHaveAttribute("data-variant", "destructive");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
});

// Bug #69: the box kept the last text (and its save id, so the next save was
// treated as the same save) when opened again without reloading the page.
test('"+ New" starts empty each time it opens', async ({ page }) => {
  let dialog = await openNew(page);
  await dialog.getByRole("textbox", { name: "Link or note" }).fill("https://example.com/first");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  dialog = await openNew(page, { load: false });
  await expect(dialog.getByRole("textbox", { name: "Link or note" })).toHaveValue("");
});

test('the "+ New" box passes the accessibility scan', async ({ page }) => {
  const dialog = await openNew(page);
  await expect(dialog).toBeVisible();
  await waitForAnimations(page);
  let results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
  await dialog
    .getByRole("textbox", { name: "Link or note" })
    .fill("https://breadblog.example/levain");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("button", { name: "Add Food (suggested)" })).toBeVisible();
  await waitForAnimations(page);
  results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});

// Found on the preview: a long link pushed the box and the saved title past
// the dialog's right edge.
test('a long link stays inside the "+ New" box and its save sheet', async ({ page }) => {
  const dialog = await openNew(page);
  const long = `https://www.reddit.com/r/interestingasfuck/comments/1ya40y3/${"an_earthquake_jolted_".repeat(4)}cats/`;
  const box = dialog.getByRole("textbox", { name: "Link or note" });
  await box.fill(long);
  const inside = async (el: import("@playwright/test").Locator) => {
    const outer = (await dialog.boundingBox())!;
    const inner = (await el.boundingBox())!;
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
  };
  await inside(box);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Saved to library")).toBeVisible();
  await inside(dialog.getByRole("textbox", { name: "Note" }));
  await inside(dialog.getByRole("list", { name: "Categories" }));
});

// Issue #114: "Open it" sometimes did nothing, because the new bookmark only
// reached the list when the list reloaded. The row now shows the moment Save
// answers (architecture pattern 14), so Open it always has a row to open.
// In browser tests the list never reloads with the new bookmark, so this
// failed every time before the fix.
test('a link saved with "+ New" is in the list at once, and Open it opens it', async ({ page }) => {
  const dialog = await openNew(page);
  await dialog
    .getByRole("textbox", { name: "Link or note" })
    .fill("https://example.com/just-saved-loaf");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Saved to library")).toBeVisible();
  await expect(page.locator("main").getByText("example.com/just-saved-loaf")).toHaveCount(1);
  await dialog.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Open it" }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("link", { name: "Open in new tab" })).toHaveAttribute(
    "href",
    "https://example.com/just-saved-loaf",
  );
});
