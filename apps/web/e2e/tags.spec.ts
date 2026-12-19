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
  await expect(
    tags.getByRole("button", { name: "Show everything tagged sourdough" }),
  ).toBeVisible();
  await expect(tags.getByRole("button", { name: "Show everything tagged recipe" })).toContainText(
    "recipe",
  );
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
  await expect(
    tags.getByRole("button", { name: "Show everything tagged sourdough" }),
  ).toBeVisible();
  // A new one with Enter; a typed # is dropped.
  await box.fill("#mobility");
  await box.press("Enter");
  await expect(tags.getByRole("button", { name: "Show everything tagged mobility" })).toBeVisible();
  await expect(box).toHaveValue("");
});

test("a new tag shows at once, and tags keep the order they were added", async ({ page }) => {
  await openDetails(page, /hip mobility/);
  const tags = page.getByRole("list", { name: "Tags", exact: true });
  // Slow every save down, so only an instant screen change passes.
  let saved = 0;
  await page.route("**/*", async (route) => {
    const save = route.request().method() === "POST" && !!route.request().headers()["next-action"];
    if (save) await new Promise((done) => setTimeout(done, 2000));
    await route.fallback();
  });
  page.on("requestfinished", (r) => {
    // Only the two tag saves (the app sends them one after the other).
    if (/"(zebra|apple)"/.test(r.postData() ?? "")) saved += 1;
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
  await expect.poll(() => saved, { timeout: 10_000 }).toBe(2);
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
  await expect(tags.getByRole("button", { name: /tagged sourdough/ })).toHaveCount(0);
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect(tags.getByRole("button", { name: /tagged sourdough/ })).toBeVisible();
});

test("tapping a tag shows everything with it", async ({ page }) => {
  const tags = await openDetails(page, /sourdough starter/);
  await tags.getByRole("button", { name: "Show everything tagged sourdough" }).click();
  await expect(page).toHaveURL(/\/t\/tag-sourdough$/);
  await expect(page.getByRole("heading", { level: 1, name: "#sourdough" })).toBeVisible();
  const list = page.getByRole("list", { name: "Bookmarks" });
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("button", { name: "More for #sourdough" })).toBeVisible();
});

test("an unknown tag is not found", async ({ page }) => {
  const res = await page.goto("/t/nope");
  expect(res?.status()).toBe(404);
});
