import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { waitForAnimations } from "./support/settled";

// Browser tests run without Supabase, so Save explains that saving isn't set
// up instead of writing anything. The saving rules themselves (NAV-1) are
// tested in packages/core/tests/capture.test.ts.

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
  await expect(dialog.getByRole("alert")).toHaveText(/isn't set up/);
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
  const results = await new AxeBuilder({ page }).analyze();
  expect(results.violations.map((v) => v.id)).toEqual([]);
});
