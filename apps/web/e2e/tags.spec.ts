import { expect, test, type Page } from "@playwright/test";

// Tags on the Details tab (spec 4.3), on the made-up test library. Each test
// gets its own `shoebox-test` cookie, so its changes stay its own.

test.beforeEach(async ({ page, context }, info) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
  await context.addCookies([
    { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
  ]);
});

async function openDetails(page: Page, title: RegExp) {
  await page.goto("/");
  await page.getByRole("list", { name: "Bookmarks" }).getByRole("button", { name: title }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("tab", { name: /Details/ }).click();
  return panel.getByRole("list", { name: "Tags" });
}

test("a bookmark's tags show on Details, AI tags with a sparkle", async ({ page }) => {
  const tags = await openDetails(page, /sourdough starter/);
  await expect(tags.getByRole("listitem").filter({ hasText: "sourdough" })).toBeVisible();
  await expect(tags.getByRole("listitem").filter({ hasText: "recipe" })).toBeVisible();
  await expect(tags.getByRole("img", { name: "Added by AI" })).toHaveCount(1);
});

test("Add tag offers existing tags and makes new ones", async ({ page }) => {
  const tags = await openDetails(page, /hip mobility/);
  await tags.getByRole("button", { name: "Add tag" }).click();
  const box = page.getByRole("textbox", { name: "Add a tag" });
  // Existing tags are offered as you type.
  await box.fill("sour");
  const offers = page.getByRole("list", { name: "Offered tags" });
  await expect(offers.getByRole("button", { name: "#sourdough" })).toBeVisible();
  await offers.getByRole("button", { name: "#sourdough" }).click();
  await expect(tags.getByRole("button", { name: "Remove tag sourdough" })).toBeVisible();
  // A new one with Enter; a typed # is dropped.
  await box.fill("#mobility");
  await box.press("Enter");
  await expect(tags.getByRole("button", { name: "Remove tag mobility" })).toBeVisible();
  await expect(box).toHaveValue("");
});

test("a new tag shows at once, and tags keep the order they were added", async ({ page }) => {
  await openDetails(page, /hip mobility/);
  const tags = page.getByRole("list", { name: "Tags", exact: true });
  // Slow every save down, so only an instant screen change passes.
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 2000));
    await route.fallback();
  });
  await tags.getByRole("button", { name: "Add tag" }).click();
  const box = page.getByRole("textbox", { name: "Add a tag" });
  await box.fill("zebra");
  await box.press("Enter");
  await expect(tags).toContainText("zebra", { timeout: 500 });
  await expect(box).toHaveValue("");
  // Still saving: the list says so (and leaving the page would ask first).
  await expect(tags).toHaveAttribute("aria-busy", "true");
  await box.fill("apple");
  await box.press("Enter");
  await expect(tags).toContainText("apple", { timeout: 500 });
  await expect(tags.getByRole("listitem").first()).toContainText("zebra");
  // Once both saves are done, a fresh load keeps the order they were added, not A to Z.
  await expect(tags).not.toHaveAttribute("aria-busy", "true", { timeout: 15_000 });
  await expect(async () => {
    await openDetails(page, /hip mobility/);
    const again = page.getByRole("list", { name: "Tags", exact: true });
    await expect(again.getByRole("listitem").nth(0)).toContainText("zebra", { timeout: 1000 });
    await expect(again.getByRole("listitem").nth(1)).toContainText("apple", { timeout: 1000 });
  }).toPass();
});

test("× takes a tag off, and Undo puts it back", async ({ page }) => {
  const tags = await openDetails(page, /sourdough starter/);
  await tags.getByRole("button", { name: "Remove tag sourdough" }).click();
  await expect(page.getByRole("status")).toContainText("Removed #sourdough");
  await expect(tags.getByRole("button", { name: "Remove tag sourdough" })).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(tags.getByRole("button", { name: "Remove tag sourdough" })).toBeVisible();
});

test("right-click on a tag manages it, with no separate tag page", async ({ page }) => {
  const tags = await openDetails(page, /sourdough starter/);
  const pill = tags.getByRole("listitem").filter({ hasText: "sourdough" });
  await pill.click({ button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Rename…" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Merge into…" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Remove tag" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Rename…" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename tag" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("bread");
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("status")).toContainText("Renamed to #bread");
  // Still on the same bookmark: managing a tag never opens another screen.
  await expect(page.getByRole("region", { name: "Bookmark" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/t\//);
});

test("long-press on a tag opens the same menu (the phone's right-click)", async ({ page }) => {
  const tags = await openDetails(page, /sourdough starter/);
  const pill = tags.locator('[data-tag-menu="sourdough"]');
  const box = (await pill.boundingBox())!;
  const at = { clientX: box.x + 8, clientY: box.y + box.height / 2, pointerType: "touch" };
  await pill.dispatchEvent("pointerdown", { ...at, isPrimary: true, pointerId: 1 });
  await page.waitForTimeout(900);
  await expect(page.getByRole("menuitem", { name: "Merge into…" })).toBeVisible();
});

test("removing a tag, its Undo, and renaming all show at once", async ({ page }) => {
  const tags = await openDetails(page, /sourdough starter/);
  // Slow every save down, so only an instant screen change passes.
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST") await new Promise((done) => setTimeout(done, 2000));
    await route.fallback();
  });
  const notice = page.getByRole("status").and(page.locator("[aria-live]"));
  const fast = { timeout: 500 };
  // × on one bookmark.
  await tags.getByRole("button", { name: "Remove tag sourdough" }).click();
  await expect(notice).toContainText("Removed #sourdough", fast);
  await expect(tags.getByRole("button", { name: "Remove tag sourdough" })).toHaveCount(0, fast);
  await notice.getByRole("button", { name: "Undo" }).click();
  await expect(tags.getByRole("button", { name: "Remove tag sourdough" })).toBeVisible(fast);
  // Remove tag from the right-click menu.
  await tags.locator('[data-tag-menu="recipe"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Remove tag" }).click();
  await expect(notice).toContainText("Removed #recipe from", fast);
  await expect(tags.getByRole("button", { name: "Remove tag recipe" })).toHaveCount(0, fast);
  await notice.getByRole("button", { name: "Undo" }).click();
  await expect(tags.getByRole("button", { name: "Remove tag recipe" })).toBeVisible(fast);
  // Rename.
  await tags.locator('[data-tag-menu="sourdough"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename…" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename tag" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("levain");
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(tags.getByRole("button", { name: "Remove tag levain" })).toBeVisible(fast);
  await expect(notice).toContainText("Renamed to #levain", fast);
});

test("renaming to a name another tag has is refused at once", async ({ page }) => {
  const tags = await openDetails(page, /sourdough starter/);
  await tags.locator('[data-tag-menu="sourdough"]').click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename…" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename tag" });
  await dialog.getByRole("textbox", { name: "Name" }).fill("Recipe");
  await dialog.getByRole("button", { name: "Rename" }).click();
  await expect(dialog.getByRole("alert")).toContainText("Merge into");
});

test("tapping a tag shows the Library filtered by it, with a chip", async ({ page }) => {
  const tags = await openDetails(page, /sourdough starter/);
  await tags.getByRole("button", { name: "Show everything tagged sourdough" }).click();
  await expect(page).toHaveURL(/[?&]tag=tag-sourdough/);
  await expect(page.getByText("1 bookmark", { exact: true })).toBeVisible();
  const list = page.getByRole("list", { name: "Bookmarks" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  const row = page.getByRole("toolbar", { name: "Filters" });
  await row.getByRole("button", { name: /sourdough/ }).click();
  await expect(page).not.toHaveURL(/tag=/);
  await expect(page.getByText("6 bookmarks")).toBeVisible();
});

test("on the phone, Back from a tag's filtered Library goes back to the whole Library", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "On a wide screen the tag is a filter: back-closes-bookmark.spec.ts");
  const tags = await openDetails(page, /sourdough starter/);
  await tags.getByRole("button", { name: "Show everything tagged sourdough" }).click();
  await expect(page).toHaveURL(/[?&]tag=tag-sourdough/);
  await expect(page.getByText("1 bookmark", { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page).not.toHaveURL(/tag=/);
  await expect(page.getByText("6 bookmarks")).toBeVisible();
});

test("the Filters panel has a searchable tag list with counts", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("toolbar", { name: "Filters" })
    .getByRole("button", { name: "Filters" })
    .click();
  const panel = page.getByRole("dialog", { name: "Filters" });
  const tagList = panel.getByRole("group", { name: "Tags to filter by" });
  await expect(tagList.getByRole("button", { name: /#sourdough/ })).toContainText("1");
  await panel.getByRole("textbox", { name: "Find a tag to filter by" }).fill("pow");
  await expect(tagList.getByRole("button")).toHaveCount(1);
  await tagList.getByRole("button", { name: /#power/ }).click();
  await expect(page).toHaveURL(/tag=tag-power/);
  await expect(panel.getByText("Show 1 bookmark")).toBeVisible();
});

test("a tag has no page of its own", async ({ page }) => {
  const res = await page.goto("/t/tag-sourdough");
  expect(res?.status()).toBe(404);
});
