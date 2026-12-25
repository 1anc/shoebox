import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { AFTER_SERVER, AT_ONCE, slowServer } from "./support/instant";
import { waitForAnimations } from "./support/settled";

// Browser tests run without Supabase, so Save pretends it worked and the save
// sheet shows made-up details and suggestions (save-sheet-actions.ts). The
// saving rules themselves (NAV-1) are tested in packages/core/tests/capture.test.ts.

async function openNew(page: Page, { load = true } = {}) {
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

// Spec 2.1, Issue #137: the made-up answer for a new page is Bread.
test("the picker on the save sheet guesses from the page being saved", async ({ page }) => {
  const dialog = await openNew(page);
  await dialog
    .getByRole("textbox", { name: "Link or note" })
    .fill("https://www.theperfectloaf.com/new-page");
  await dialog.getByRole("button", { name: "Save" }).click();
  await dialog.getByRole("button", { name: "Choose" }).click();
  const picker = page.getByRole("dialog", { name: "Categories" });
  await expect(picker.locator("button[aria-pressed]").nth(1)).toHaveText("Food › Bread");
});

// What a slow or changing answer does. The answers are made up here, so each
// test decides what arrives and when.
const guessesUrl = "**/api/category-guesses/*";
const openCategories = async (page: Page, row: RegExp) => {
  await page.getByRole("button", { name: row }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("tab", { name: /Details/ }).click();
  await panel.getByRole("button", { name: /^(Change|Add a category)$/ }).click();
  return page.getByRole("dialog", { name: "Categories" }).locator("button[aria-pressed]");
};

test("late guesses join after what is there, and never hold up a change", async ({
  page,
}, info) => {
  // Its own copy of the test library, because this test changes it.
  await page.context().addCookies([
    {
      name: "shoebox-test",
      value: `guesses-${info.project.name}-${Date.now()}`,
      url: "http://localhost:3100",
    },
  ]);
  let answer = () => {};
  const told = new Promise<void>((r) => (answer = r));
  await page.route(guessesUrl, async (route) => {
    await told;
    await route.continue();
  });
  await page.goto("/");
  const chips = await openCategories(page, /homelab rack/);
  // Its own category, ticked, and no wrong ones while the answer is awaited.
  await expect(chips).toHaveText(["Browse all", "Homelab"]);
  await waitForAnimations(page);
  const places = async () => [await chips.nth(0).boundingBox(), await chips.nth(1).boundingBox()];
  const before = await places();

  // A change made meanwhile reaches the server without waiting for the guess.
  const saved = page.waitForRequest((r) => r.method() === "POST", { timeout: 1000 });
  await chips.nth(1).click();
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await saved;

  await page.getByRole("button", { name: "Add a category" }).click();
  await expect(chips).toHaveText(["Browse all"]);
  await waitForAnimations(page);
  const all = await chips.first().boundingBox();
  answer();
  await expect(chips).toHaveText(["Browse all", "Homelab", "Travel", "Food", "Food › Bread"]);
  expect((await chips.first().boundingBox())!.x).toBe(all!.x);
  expect(before[0]!.x).toBe(all!.x);
});

test("the guesses are asked for again once the title arrives, in an open picker", async ({
  page,
}) => {
  let asks = 0;
  await page.route(guessesUrl, (route) =>
    route.fulfill({ json: { categories: ++asks === 1 ? ["travel"] : ["homelab", "travel"] } }),
  );
  let details = () => {};
  const arrived = new Promise<void>((r) => (details = r));
  const dialog = await openNew(page);
  await dialog.getByRole("textbox", { name: "Link or note" }).fill("https://new.example/x");
  // Save goes through; the sheet's looks for details after it wait until told.
  let posts = 0;
  await page.route("**/*", async (route) => {
    if (route.request().method() === "POST" && ++posts > 1) await arrived;
    await route.fallback();
  });
  await dialog.getByRole("button", { name: "Save" }).click();
  await dialog.getByRole("button", { name: "Choose" }).click();
  const chips = page.getByRole("dialog", { name: "Categories" }).locator("button[aria-pressed]");
  await expect(chips.nth(1)).toHaveText("Travel");
  details();
  // Asked again for the real title; what was shown keeps its place.
  await expect.poll(() => asks).toBe(2);
  await expect(chips.nth(1)).toHaveText("Travel");
});

test("no answer to the guesses leaves the picker working", async ({ page }) => {
  await page.route(guessesUrl, (route) => route.fulfill({ status: 502, json: {} }));
  await page.goto("/");
  const chips = await openCategories(page, /homelab rack/);
  await expect(chips).toHaveText(["Browse all", "Homelab"]);
  await page.getByPlaceholder("Search or create a category").fill("Travel");
  await expect(page.getByRole("button", { name: "Travel" }).last()).toBeVisible();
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
  await inside(dialog.getByRole("textbox", { name: "Note", exact: true }));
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

// Spec 2.1: the box shows Categories and Note from the start, and Save
// changes only the status line, so nothing moves while the save is on its way.
test('"+ New" shows every field from the start, and Save moves nothing', async ({ page }) => {
  const dialog = await openNew(page);
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/changes")) sent.push(r.postData() ?? "");
  });
  await dialog.getByRole("textbox", { name: "Link or note" }).fill("https://example.com/c-loaf");
  await dialog.getByRole("button", { name: "Choose" }).click();
  const picker = page.getByRole("dialog", { name: /categor/i });
  await picker.getByText("Travel", { exact: true }).first().click();
  await picker.getByRole("button", { name: "Done" }).click();
  const note = dialog.getByRole("textbox", { name: "Note", exact: true });
  await note.fill("Try the overnight method");
  await waitForAnimations(page);
  const before = await dialog.boundingBox();

  await slowServer(page);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Saving…")).toBeVisible(AT_ONCE);
  await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible(AT_ONCE);
  await expect(note).toHaveValue("Try the overnight method");
  await expect(dialog.getByRole("button", { name: "Remove Travel" })).toBeVisible();
  const during = await dialog.boundingBox();
  expect(Math.round(during!.y)).toBe(Math.round(before!.y));
  expect(Math.round(during!.height)).toBe(Math.round(before!.height));

  await expect(dialog.getByText("Saved to library")).toBeVisible(AFTER_SERVER);
  // The new row in the list shows the picked category the moment the save answers.
  // (The list is hidden from roles while the box is open, so CSS finds the row.)
  const row = page.locator("main li").filter({ hasText: "example.com/c-loaf" });
  await expect(row).toContainText("Travel");
  // The real title and suggestions fill in below; the box's top stays put.
  await waitForAnimations(page);
  expect(Math.round((await dialog.boundingBox())!.y)).toBe(Math.round(before!.y));
  // What was picked before Save is sent once the bookmark exists.
  await expect.poll(() => sent.some((b) => b.includes("travel"))).toBe(true);
  await expect.poll(() => sent.some((b) => b.includes("Try the overnight method"))).toBe(true);
});

// Product rule 2: saving a link that's already there only ever adds to it.
test("saving a link again adds categories and a note, and takes nothing away", async ({
  page,
}, info) => {
  await page
    .context()
    .addCookies([
      { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
    ]);
  const dialog = await openNew(page);
  await dialog
    .getByRole("textbox", { name: "Link or note" })
    .fill("https://www.theperfectloaf.com/keeping-a-starter/");
  await dialog.getByRole("button", { name: "Choose" }).click();
  const picker = page.getByRole("dialog", { name: /categor/i });
  await picker.getByRole("button", { name: "Homelab", exact: true }).first().click();
  await picker.getByRole("button", { name: "Done" }).click();
  await dialog.getByRole("textbox", { name: "Note", exact: true }).fill("Bake on Sunday");
  await slowServer(page);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByText("Already in your library")).toBeVisible(AFTER_SERVER);
  // The sheet shows what it had and what was added.
  await expect(dialog.getByRole("button", { name: /Remove .*Bread/ })).toBeVisible(AFTER_SERVER);
  await expect(dialog.getByRole("button", { name: "Remove Homelab" })).toBeVisible();
  await expect(dialog.getByRole("textbox", { name: "Note", exact: true })).toHaveValue(
    "Try the fridge method in January.\n\nBake on Sunday",
  );
  await dialog.getByRole("button", { name: "Done" }).click();
  const row = page.locator("main li").filter({ hasText: "keep a sourdough starter" });
  await expect(row).toContainText("Bread", AFTER_SERVER);
  await expect(row).toContainText("Homelab", AFTER_SERVER);
});

test("a save that fails after the box was closed says so and keeps everything", async ({
  page,
}) => {
  const dialog = await openNew(page);
  await dialog.getByRole("textbox", { name: "Link or note" }).fill("https://example.com/lost");
  await dialog.getByRole("button", { name: "Choose" }).click();
  const picker = page.getByRole("dialog", { name: /categor/i });
  await picker.getByRole("button", { name: "Homelab", exact: true }).first().click();
  await picker.getByRole("button", { name: "Done" }).click();
  await dialog.getByRole("textbox", { name: "Note", exact: true }).fill("Keep me too");
  await slowServer(page, { fail: true });
  await dialog.getByRole("button", { name: "Save" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  const notice = page.getByRole("status").filter({ hasText: "Not saved: New link" });
  await expect(notice).toBeVisible(AFTER_SERVER);
  await notice.getByRole("button", { name: "Details" }).click();
  const asks = page.getByRole("dialog", { name: "This change wasn't saved" });
  await expect(asks).toContainText("Couldn't save. Try again.");
  await expect(asks).toContainText("https://example.com/lost");
  await expect(asks).toContainText("Keep me too");
  await page.context().clearCookies({ name: "shoebox-fail" });
  const sent: string[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/changes")) sent.push(r.postData() ?? "");
  });
  await asks.getByRole("button", { name: "Save now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saving…" })).toBeVisible(AT_ONCE);
  await expect(page.getByText("Everything is saved")).toBeVisible({ timeout: 10_000 });
  // The note and the category follow the bookmark.
  expect(sent.at(-1)).toContain("Keep me too");
  expect(sent.at(-1)).toContain("homelab");
});

test("a quick double-click on Save doesn't also close the box", async ({ page }) => {
  const dialog = await openNew(page);
  await dialog.getByRole("textbox", { name: "Link or note" }).fill("https://example.com/twice");
  await dialog.getByRole("button", { name: "Save" }).dblclick();
  await expect(dialog.getByText("Saved to library")).toBeVisible();
  await expect(dialog).toBeVisible();
});

test("Save turns into Done without losing keyboard focus", async ({ page }) => {
  const dialog = await openNew(page);
  await dialog.getByRole("textbox", { name: "Link or note" }).fill("https://example.com/focus");
  await dialog.getByRole("button", { name: "Save" }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "Done" })).toBeFocused();
});

test("a save that fails keeps the link, the categories and the note", async ({ page }) => {
  const dialog = await openNew(page);
  await dialog.getByRole("textbox", { name: "Link or note" }).fill("https://example.com/f-loaf");
  await dialog.getByRole("textbox", { name: "Note", exact: true }).fill("Keep me");
  await slowServer(page, { fail: true });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog.getByRole("alert")).toBeVisible(AFTER_SERVER);
  await expect(dialog.getByRole("textbox", { name: "Link or note" })).toHaveValue(
    "https://example.com/f-loaf",
  );
  await expect(dialog.getByRole("textbox", { name: "Note", exact: true })).toHaveValue("Keep me");
  await expect(dialog.getByRole("button", { name: "Save" })).toBeEnabled();
});
