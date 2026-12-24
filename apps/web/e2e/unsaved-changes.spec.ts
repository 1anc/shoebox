import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page, type Route } from "@playwright/test";
import { AT_ONCE } from "./support/instant";
import { expectNoOverlaps, WIDTHS } from "./support/layout";
import { waitForAnimations } from "./support/settled";

// No change is ever lost without a word when the server doesn't answer
// (spec 1, Issue #168). What the outbox does in each case is tested faster in
// tests/outbox.test.ts; these go through the real app, server and storage.

const CHANGES = "**/api/changes";
const LATE = "Not saved yet. Trying again…";

test.beforeEach(async ({ page, context }, info) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
  await context.addCookies([
    { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
  ]);
});

const mine = (project: string) => (project === "phone" ? /Quiet cafés/ : /hip mobility/);
const status = (page: Page, text: string | RegExp) =>
  page.getByRole("status").filter({ hasText: text });
const list = (page: Page) => page.getByRole("list", { name: "Bookmarks" });

async function fromMenu(page: Page, title: RegExp, item: string) {
  await list(page).getByRole("button", { name: title }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: item }).click();
}
/** Never answers, whatever is sent (and to the settle address too). */
async function noAnswer(page: Page) {
  const hang = () => new Promise<void>(() => {});
  await page.route(`${CHANGES}**`, hang);
  return () => page.unroute(`${CHANGES}**`, hang);
}
/** Refuses the connection, as when the phone has no signal. */
async function noConnection(page: Page) {
  const cut = (route: Route) => route.abort();
  await page.route(`${CHANGES}**`, cut);
  return () => page.unroute(`${CHANGES}**`, cut);
}

test("a hung change says it isn't saved yet, saves itself, and holds up nothing", async ({
  page,
}, info) => {
  test.slow();
  const title = mine(info.project.name);
  await page.goto("/");
  const back = await noAnswer(page);
  await fromMenu(page, title, "Archive");
  await expect(status(page, "Archived")).toBeVisible(AT_ONCE);
  await expect(status(page, LATE)).toBeVisible({ timeout: 13_000 });
  // The bookmark stays away meanwhile: nothing jumps back.
  await expect(list(page).getByRole("button", { name: title })).toHaveCount(0);
  await back();
  await expect(status(page, LATE)).toHaveCount(0, { timeout: 25_000 });
  // And it really is saved.
  await page.reload();
  await expect(list(page)).toBeVisible();
  await expect(list(page).getByRole("button", { name: title })).toHaveCount(0);
});

test("a change that was saved but whose answer got lost isn't made twice", async ({
  page,
}, info) => {
  test.slow();
  const title = mine(info.project.name);
  await page.goto("/");
  let sent = 0;
  await page.route(CHANGES, async (route) => {
    if (++sent > 1) return route.fallback();
    await route.fetch();
    await new Promise(() => {});
  });
  await fromMenu(page, title, "Move to Trash");
  await expect(status(page, "Moved to Trash")).toBeVisible(AT_ONCE);
  await expect.poll(() => sent, { timeout: 15_000 }).toBe(2);
  await expect(status(page, LATE)).toHaveCount(0);
  await expect(page.getByText(/Couldn't|nothing was changed/)).toHaveCount(0);
  await expect(list(page).getByRole("button", { name: title })).toHaveCount(0);
});

test("a quick Undo is saved, however long the first request takes to arrive", async ({
  page,
}, info) => {
  const title = mine(info.project.name);
  await page.goto("/");
  let sent = 0;
  await page.route(CHANGES, async (route) => {
    if (++sent === 1) await new Promise((r) => setTimeout(r, 2000));
    await route.fallback();
  });
  await fromMenu(page, title, "Archive");
  await status(page, "Archived").getByRole("button", { name: "Undo" }).click();
  await expect(list(page).getByRole("button", { name: title })).toBeVisible(AT_ONCE);
  await expect.poll(() => sent).toBe(2);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText(/changed again since/)).toHaveCount(0);
  await page.reload();
  await expect(list(page).getByRole("button", { name: title })).toBeVisible();
});

test("a hung change doesn't hold up moving around, or other changes", async ({ page }, info) => {
  const title = mine(info.project.name);
  await page.goto("/");
  let hung = 0;
  await page.route(CHANGES, (route) => (++hung === 1 ? new Promise(() => {}) : route.fallback()));
  await fromMenu(page, title, "Archive");
  await expect(status(page, "Archived")).toBeVisible();
  const go = (name: RegExp) =>
    page.getByRole("link", { name }).filter({ visible: true }).first().click();
  // The phone has no Inbox link on screen, so there it is a category.
  if (info.project.name === "phone") await go(/^Categories/);
  const place = info.project.name === "phone" ? "Food" : "Inbox";
  await go(new RegExp(`^${place}`));
  await expect(page.getByRole("heading", { level: 1, name: place })).toBeVisible({
    timeout: 3000,
  });
  const second = page.waitForResponse(CHANGES, { timeout: 3000 });
  await list(page).getByRole("button").first().click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel
    .getByRole("button", { name: /favorite/i })
    .first()
    .click();
  expect((await second).ok()).toBe(true);
});

test("a category made in Select many is added, even with Done before the server answers", async ({
  page,
}, info) => {
  test.skip(info.project.name === "phone", "The same dialog on both.");
  await page.goto("/");
  await page.route(CHANGES, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.fallback();
  });
  const rows = list(page).getByRole("button");
  await rows.nth(0).click({ modifiers: ["ControlOrMeta"] });
  await page
    .getByRole("toolbar")
    .getByRole("button", { name: /category/i })
    .click();
  const dialog = page.getByRole("dialog", { name: "Add to category" });
  await dialog.getByRole("textbox").fill("Quilting");
  await dialog.getByRole("button", { name: /Quilting/ }).click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(status(page, "“Quilting”")).toBeVisible(AT_ONCE);
  await page.waitForLoadState("networkidle");
  await page.reload();
  await expect(list(page).getByText("Quilting")).toBeVisible();
});

/** Moves a bookmark to Trash without a connection, until Shoebox asks about it. */
async function untilAsked(page: Page, title: RegExp) {
  await page.clock.install();
  await page.goto("/");
  const back = await noConnection(page);
  await fromMenu(page, title, "Move to Trash");
  await expect(status(page, "Moved to Trash")).toBeVisible(AT_ONCE);
  await page.clock.runFor(130_000);
  // Without a connection it can't know, so it doesn't ask yet.
  await expect(status(page, LATE)).toBeVisible();
  await back();
  await page.clock.runFor(6000);
  await expect(status(page, /^Not saved: Move “.*” to Trash/)).toBeVisible();
}

test("after 2 minutes it asks: Details, Don't save with Undo, and Save now", async ({
  page,
}, info) => {
  const title = mine(info.project.name);
  await untilAsked(page, title);
  // Not saved, so the bookmark is back.
  await expect(list(page).getByRole("button", { name: title })).toBeVisible();
  // It doesn't open itself, though, and the notice leaves "+ New" free.
  await expect(page.getByRole("region", { name: "Bookmark" })).toHaveCount(0);
  const notice = status(page, "Not saved: Move");
  const plus = await page
    .getByRole("button", { name: /^New/ })
    .filter({ visible: true })
    .first()
    .boundingBox();
  const at = (await notice.boundingBox())!;
  expect(at.y + at.height <= plus!.y || at.x >= plus!.x + plus!.width).toBe(true);
  await notice.getByRole("button", { name: "Details" }).click();
  const dialog = page.getByRole("dialog", { name: "This change wasn't saved" });
  // Nothing covers the dialog, and Enter would save, not throw away.
  await expect(notice).toBeHidden();
  await expect(dialog.getByRole("button", { name: "Save now" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(notice.getByRole("button", { name: "Details" })).toBeFocused();
  await notice.getByRole("button", { name: "Details" }).click();
  await dialog.getByRole("button", { name: "Don't save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await status(page, "Change not saved").getByRole("button", { name: "Undo" }).click();
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Save now" }).click();
  await expect(status(page, "Everything is saved")).toBeVisible();
  await expect(list(page).getByRole("button", { name: title })).toHaveCount(0);
  await page.clock.runFor(4500);
  await expect(status(page, "Everything is saved")).toHaveCount(0);
});

test("the notice and the question fit every width and pass the accessibility scan", async ({
  page,
}, info) => {
  test.skip(info.project.name === "phone", "Sets its own widths.");
  await untilAsked(page, mine(info.project.name));
  for (const { width, height } of WIDTHS)
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width, height });
      await expectNoOverlaps(status(page, "Not saved: Move"));
      await status(page, "Not saved: Move").getByRole("button", { name: "Details" }).click();
      const dialog = page.getByRole("dialog", { name: "This change wasn't saved" });
      await expect(dialog).toBeVisible();
      await page.clock.runFor(500);
      await waitForAnimations(page);
      await expectNoOverlaps(dialog);
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map((v) => v.id)).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
});

test("changes left behind when the app was closed are asked about when it opens", async ({
  page,
  context,
}, info) => {
  test.slow();
  const title = mine(info.project.name);
  await page.goto("/");
  const cut = (route: Route) => route.abort();
  await context.route(`${CHANGES}**`, cut);
  await fromMenu(page, title, "Archive");
  await expect(status(page, "Archived")).toBeVisible();
  // Swiped away: ended on the spot, with no question and no time to finish.
  // (A page that is closed normally often still gets a last try out.)
  const ended = page.waitForEvent("crash");
  await page.goto("chrome://crash").catch(() => {});
  await ended;
  await context.unroute(`${CHANGES}**`, cut);
  const again = await context.newPage();
  await again.goto("/");
  await expect(list(again).getByRole("button", { name: title })).toBeVisible();
  const notice = status(again, "Not saved: Archive “");
  await expect(notice).toBeVisible({ timeout: 15_000 });
  await notice.getByRole("button", { name: "Save now" }).click();
  await expect(status(again, "Everything is saved")).toBeVisible();
  await expect(list(again).getByRole("button", { name: title })).toHaveCount(0);
});

test('"+ New" keeps what was typed, says so, and saves it once', async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await page.getByRole("button", { name: /^New/ }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New" });
  const box = dialog.getByRole("textbox", { name: "Link or note" });
  const note = dialog.getByRole("textbox", { name: "Note", exact: true });
  await box.fill("Bake on Sunday");
  await note.fill("Overnight");
  const back = await noConnection(page);
  await dialog.getByRole("button", { name: "Save" }).click();
  await page.clock.runFor(12_000);
  await expect(dialog).toContainText(LATE);
  await page.clock.runFor(120_000);
  await back();
  await page.clock.runFor(6000);
  await expect(dialog).toContainText("Not saved. Your text is still here.");
  await expect(box).toHaveValue("Bake on Sunday");
  await expect(note).toHaveValue("Overnight");
  // Closing the box now doesn't lose it either.
  await page.keyboard.press("Escape");
  const notice = status(page, "Not saved: New note");
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "Details" }).click();
  const asks = page.getByRole("dialog", { name: "This change wasn't saved" });
  await expect(asks).toContainText("Bake on Sunday");
  await expect(asks).toContainText("Overnight");
  await asks.getByRole("button", { name: "Save now" }).click();
  await expect(status(page, "Everything is saved")).toBeVisible();
});

test("tags and Review say it too when nothing answers", async ({ page }) => {
  await page.clock.install();
  const late = async (act: () => Promise<void>, path: string) => {
    await page.goto(path);
    const back = await noConnection(page);
    await act();
    await page.clock.runFor(12_000);
    await expect(status(page, LATE)).toBeVisible();
    await back();
    await page.clock.runFor(6000);
    await expect(status(page, LATE)).toHaveCount(0);
  };
  await late(async () => {
    await list(page)
      .getByRole("button", { name: /sourdough starter/ })
      .click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    await panel.getByRole("button", { name: "Remove tag recipe" }).click();
  }, "/");
  await late(
    () =>
      page
        .getByRole("button", { name: /^Approve(?! all)/ })
        .first()
        .click(),
    "/review",
  );
  await expect(status(page, "Undo")).toBeVisible();
});

test("Restore and Delete forever say what happened when nothing answers (Issue #186)", async ({
  page,
}, info) => {
  test.slow();
  const title = mine(info.project.name);
  await page.goto("/");
  await fromMenu(page, title, "Move to Trash");
  await expect(status(page, "Moved to Trash")).toBeVisible();
  await page.goto("/trash");
  const trash = page.getByRole("list", { name: "In Trash" });
  let back = await noConnection(page);
  await trash.getByRole("button", { name: "More" }).first().click();
  await page.getByRole("menuitem", { name: "Delete forever" }).click();
  await expect(status(page, "Deleted forever")).toBeVisible(AT_ONCE);
  // The notice goes after 15 seconds, and only then is it deleted.
  await expect(status(page, "Not deleted yet. Checking…")).toBeVisible({ timeout: 30_000 });
  await back();
  await expect(status(page, /Not done: Delete “.*” forever. Nothing was deleted./)).toBeVisible({
    timeout: 10_000,
  });
  await expect(trash.getByRole("listitem")).toHaveCount(1);

  back = await noConnection(page);
  await trash.getByRole("button", { name: /^Restore/ }).click();
  await expect(status(page, LATE)).toBeVisible({ timeout: 13_000 });
  await back();
  await expect(status(page, "Restored")).toBeVisible({ timeout: 10_000 });
  await expect(trash).toHaveCount(0);
});
