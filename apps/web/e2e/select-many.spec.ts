import { expect, test, type Page } from "@playwright/test";
import { AFTER_SERVER, AT_ONCE, slowServer } from "./support/instant";

// Select many (spec 4.5) on the made-up test library. Each test gets its own
// `shoebox-test` cookie, so its changes stay its own.

test.beforeEach(async ({ page, context }, info) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
  await context.addCookies([
    { name: "shoebox-test", value: `${info.testId}-${info.retry}`, url: "http://localhost:3100" },
  ]);
});

// The Undo notice (the Saved copy tab has its own hidden status line).
const notice = (page: Page) => page.getByRole("status").and(page.locator("[aria-live]"));

const row = (page: Page, title: RegExp) =>
  page.getByRole("list", { name: "Bookmarks" }).getByRole("button", { name: title });

// Select many is in the Library's ⋯ menu, on the phone and on a computer.
async function startSelecting(page: Page, _phone?: boolean) {
  await page.getByRole("button", { name: "More for the Library" }).click();
  await page.getByRole("menuitem", { name: "Select many" }).click();
}

/** The bar's ⋯ menu holds the rarely used actions. */
const more = (page: Page) =>
  page
    .getByRole("toolbar", { name: "Selected bookmarks" })
    .getByRole("button", { name: "More for the selected bookmarks" });

async function fromMore(page: Page, name: "Add tag" | "Move to Trash") {
  await more(page).click();
  await page.getByRole("menuitem", { name }).click();
}

test("the bar has the common actions; Add tag and Move to Trash are in its ⋯ menu", async ({
  page,
}, info) => {
  await page.goto("/");
  await startSelecting(page, info.project.name === "phone");
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  // Nothing selected: nothing to act on.
  await expect(more(page)).toBeDisabled();
  await row(page, /hip mobility/).click();
  // Rarely used and destructive actions never get a button (the owner, 2026-12-24).
  const names = await bar
    .getByRole("button")
    .evaluateAll((all) => all.map((b) => b.getAttribute("aria-label") ?? b.textContent));
  expect(names).toEqual([
    "Stop selecting",
    "Add to category",
    "Favorite",
    "Archive",
    "More for the selected bookmarks",
  ]);
  await more(page).click();
  const menu = page.getByRole("menu");
  await expect(menu.locator("[role=menuitem], [role=separator]")).toHaveText([
    "Add tag",
    "", // the line that sets the red item apart
    "Move to Trash",
  ]);
  await expect(menu.getByRole("menuitem", { name: "Move to Trash" })).toHaveAttribute(
    "data-variant",
    "destructive",
  );
  // Escape closes the menu only; the selection stays.
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(bar).toContainText("1 selected");
});

test("select two bookmarks and archive them, with Undo", async ({ page }, info) => {
  await page.goto("/");
  await startSelecting(page, info.project.name === "phone");
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  await expect(bar).toContainText("0 selected");
  await row(page, /hip mobility/).click();
  await row(page, /Quiet cafés/).click();
  await expect(row(page, /hip mobility/)).toHaveAttribute("aria-pressed", "true");
  await expect(bar).toContainText("2 selected");
  // Clicking a selected one again unselects it; a click doesn't open anything.
  await row(page, /Quiet cafés/).click();
  await expect(bar).toContainText("1 selected");
  await expect(page.getByRole("region", { name: "Bookmark" })).toHaveCount(0);
  await row(page, /Quiet cafés/).click();

  await bar.getByRole("button", { name: "Archive" }).click();
  await expect(notice(page)).toContainText("Archived 2 bookmarks");
  await expect(bar).toHaveCount(0);
  await expect(row(page, /hip mobility/)).toHaveCount(0);
  await expect(row(page, /Quiet cafés/)).toHaveCount(0);
  await notice(page).getByRole("button", { name: "Undo" }).click();
  await expect(row(page, /hip mobility/)).toBeVisible();
  await expect(row(page, /Quiet cafés/)).toBeVisible();
});

test("Move to Trash for the selection, and × stops selecting", async ({ page }, info) => {
  await page.goto("/");
  await startSelecting(page, info.project.name === "phone");
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  await row(page, /Gift ideas/).click();
  await fromMore(page, "Move to Trash");
  await expect(notice(page)).toContainText("Moved 1 bookmark to Trash");
  await expect(row(page, /Gift ideas/)).toHaveCount(0);
  await startSelecting(page, info.project.name === "phone");
  await bar.getByRole("button", { name: "Stop selecting" }).click();
  await expect(bar).toHaveCount(0);
  // Without selecting, a click opens the bookmark again.
  await row(page, /hip mobility/).click();
  await expect(page.getByRole("region", { name: "Bookmark" })).toBeVisible();
});

test("with the Archived filter, the bar offers Unarchive", async ({ page }, info) => {
  await page.goto("/");
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  await startSelecting(page, info.project.name === "phone");
  await row(page, /Gift ideas/).click();
  await bar.getByRole("button", { name: "Archive" }).click();
  await expect(page.locator("main[aria-busy]")).toHaveCount(0, AFTER_SERVER);
  await page.goto("/?archived=1");
  await startSelecting(page, info.project.name === "phone");
  await row(page, /Gift ideas/).click();
  await bar.getByRole("button", { name: "Unarchive" }).click();
  await expect(notice(page)).toContainText("Unarchived 1 bookmark");
  await expect(row(page, /Gift ideas/)).toHaveCount(0);
});

test("Select many is offered once: in the ⋯ menu, with no separate button", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: /^Select/ })).toHaveCount(0);
  await page.getByRole("button", { name: "More for the Library" }).click();
  await expect(page.getByRole("menuitem", { name: "Select many" })).toHaveCount(1);
});

test("tag the selection", async ({ page }, info) => {
  await page.goto("/");
  await startSelecting(page, info.project.name === "phone");
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  await row(page, /hip mobility/).click();
  await row(page, /Sleep spindles/).click();
  await fromMore(page, "Add tag");
  const dialog = page.getByRole("dialog", { name: "Add a tag" });
  await dialog.getByRole("textbox", { name: "Tag" }).fill("weekend");
  await dialog.getByRole("textbox", { name: "Tag" }).press("Enter");
  await expect(notice(page)).toContainText("Tagged 2 bookmarks #weekend");
  // The selection stays for the next action; the notice doesn't cover the bar.
  await expect(bar).toContainText("2 selected");
  const noticeBox = await notice(page).boundingBox();
  const barBox = await bar.boundingBox();
  const apart =
    noticeBox!.y + noticeBox!.height <= barBox!.y || noticeBox!.y >= barBox!.y + barBox!.height;
  expect(apart, "the Undo notice doesn't cover the bar").toBe(true);
  // The bar looks like the Undo notice (owner, 2026-12-23: it blended in).
  // (Its own colour, or that of the first box inside it that has one.)
  const look = (el: Element) =>
    [el, ...el.querySelectorAll("*")]
      .map((e) => getComputedStyle(e).backgroundColor)
      .find((c) => c !== "rgba(0, 0, 0, 0)");
  expect(await bar.evaluate(look)).toBe(await notice(page).evaluate(look));
  await bar.getByRole("button", { name: "Stop selecting" }).click();
  await row(page, /hip mobility/).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("tab", { name: /Details/ }).click();
  await expect(panel.getByRole("button", { name: "Show everything tagged weekend" })).toBeVisible();
});

test("Undo of Add tag keeps the tag on a bookmark that already had it", async ({ page }, info) => {
  await page.goto("/");
  await startSelecting(page, info.project.name === "phone");
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  await row(page, /homelab rack/).click();
  await row(page, /Sleep spindles/).click();
  await fromMore(page, "Add tag");
  const dialog = page.getByRole("dialog", { name: "Add a tag" });
  await dialog.getByRole("textbox", { name: "Tag" }).fill("power");
  await dialog.getByRole("textbox", { name: "Tag" }).press("Enter");
  await expect(notice(page)).toContainText("Tagged 2 bookmarks #power");
  await notice(page).getByRole("button", { name: "Undo" }).click();
  await bar.getByRole("button", { name: "Stop selecting" }).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  const tagged = panel.getByRole("button", { name: "Show everything tagged power" });
  await row(page, /Sleep spindles/).click();
  await panel.getByRole("tab", { name: /Details/ }).click();
  await expect(tagged).toBeHidden();
  // On the phone the bookmark covers the list; Back closes it.
  if (info.project.name === "phone") await page.goBack();
  await row(page, /homelab rack/).click();
  await panel.getByRole("tab", { name: /Details/ }).click();
  await expect(tagged).toBeVisible();
});

test("add the selection to a category, and Undo takes out only what it added", async ({
  page,
}, info) => {
  await page.goto("/");
  await startSelecting(page, info.project.name === "phone");
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  await row(page, /homelab rack/).click();
  await row(page, /hip mobility/).click();
  await bar.getByRole("button", { name: "Add to category" }).click();
  const dialog = page.getByRole("dialog", { name: "Add to category" });
  await expect(dialog).toContainText("To 2 bookmarks.");
  await dialog
    .getByRole("button", { name: /Homelab/ })
    .first()
    .click();
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(notice(page)).toContainText("Added 2 bookmarks to “Homelab”", AT_ONCE);
  await expect(bar).toContainText("2 selected");
  await notice(page).getByRole("button", { name: "Undo" }).click();
  await bar.getByRole("button", { name: "Stop selecting" }).click();
  // The rack was in Homelab before, so it stays there.
  const panel = page.getByRole("region", { name: "Bookmark" });
  await row(page, /homelab rack/).click();
  await panel.getByRole("tab", { name: /Details/ }).click();
  await expect(panel).toContainText("Homelab");
  // On the phone the bookmark covers the list; Back closes it.
  if (info.project.name === "phone") await page.goBack();
  await row(page, /hip mobility/).click();
  await panel.getByRole("tab", { name: /Details/ }).click();
  await expect(panel.getByText("Homelab", { exact: true })).toBeHidden();
});

test("tapping a new tag right away shows its list once it is saved", async ({ page }, info) => {
  await page.goto("/");
  await slowServer(page);
  await startSelecting(page, info.project.name === "phone");
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  await row(page, /hip mobility/).click();
  await row(page, /Sleep spindles/).click();
  await fromMore(page, "Add tag");
  const dialog = page.getByRole("dialog", { name: "Add a tag" });
  await dialog.getByRole("textbox", { name: "Tag" }).fill("tap-me");
  await dialog.getByRole("textbox", { name: "Tag" }).press("Enter");
  await bar.getByRole("button", { name: "Stop selecting" }).click();
  await row(page, /hip mobility/).click();
  const panel = page.getByRole("region", { name: "Bookmark" });
  await panel.getByRole("tab", { name: /Details/ }).click();
  // Still saving: the tap waits for the tag's real id, then filters.
  await panel.getByRole("button", { name: "Show everything tagged tap-me" }).click();
  await expect(page.getByRole("list", { name: "Bookmarks" }).getByRole("listitem")).toHaveCount(2, {
    timeout: 3 * AFTER_SERVER.timeout,
  });
});

test("add the selection to Favorites and take it out again, each with Undo, at once", async ({
  page,
}, info) => {
  await page.goto("/");
  await slowServer(page);
  await startSelecting(page, info.project.name === "phone");
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  const star = (title: RegExp) => row(page, title).getByRole("img", { name: "Favorite" });
  await row(page, /hip mobility/).click();
  await row(page, /Quiet cafés/).click();
  await bar.getByRole("button", { name: "Favorite", exact: true }).click();
  await expect(notice(page)).toContainText("Added 2 bookmarks to Favorites", AT_ONCE);
  await expect(star(/hip mobility/)).toBeVisible(AT_ONCE);
  await expect(star(/Quiet cafés/)).toBeVisible(AT_ONCE);
  // Still selected; now all have a star, so the same button takes them out.
  await expect(bar).toContainText("2 selected");
  await notice(page).getByRole("button", { name: "Undo" }).click();
  await expect(star(/hip mobility/)).toHaveCount(0, AT_ONCE);
  await expect(page.locator("main[aria-busy]")).toHaveCount(0, AFTER_SERVER);
  await bar.getByRole("button", { name: "Favorite", exact: true }).click();
  await expect(page.locator("main[aria-busy]")).toHaveCount(0, AFTER_SERVER);
  await bar.getByRole("button", { name: "Favorite", pressed: true }).click();
  await expect(notice(page)).toContainText("Took 2 bookmarks out of Favorites", AT_ONCE);
  await expect(star(/hip mobility/)).toHaveCount(0, AT_ONCE);
  await expect(star(/hip mobility/)).toHaveCount(0, AFTER_SERVER);
});

test("every Select many action, and its Undo, shows at once on a slow server", async ({
  page,
}, info) => {
  await page.goto("/");
  await slowServer(page);
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  const pick = async (...titles: RegExp[]) => {
    await startSelecting(page, info.project.name === "phone");
    for (const t of titles) await row(page, t).click();
  };

  // Archive: the notice shows and both leave the list at once; Undo brings them back at once.
  await pick(/hip mobility/, /Quiet cafés/);
  await bar.getByRole("button", { name: "Archive" }).click();
  await expect(notice(page)).toContainText("Archived 2 bookmarks", AT_ONCE);
  await expect(row(page, /hip mobility/)).toHaveCount(0, AT_ONCE);
  await expect(row(page, /Quiet cafés/)).toHaveCount(0, AT_ONCE);
  await notice(page).getByRole("button", { name: "Undo" }).click();
  await expect(row(page, /hip mobility/)).toBeVisible(AT_ONCE);
  await expect(row(page, /Quiet cafés/)).toBeVisible(AT_ONCE);
  await expect(page.locator("main[aria-busy]")).toHaveCount(0, AFTER_SERVER);

  // Move to Trash: gone at once, and still gone once the server has answered.
  await pick(/Gift ideas/);
  await fromMore(page, "Move to Trash");
  await expect(notice(page)).toContainText("Moved 1 bookmark to Trash", AT_ONCE);
  await expect(row(page, /Gift ideas/)).toHaveCount(0, AT_ONCE);
  await notice(page).getByRole("button", { name: "Undo" }).click();
  await expect(row(page, /Gift ideas/)).toBeVisible(AT_ONCE);
  await expect(row(page, /Gift ideas/)).toBeVisible(AFTER_SERVER);

  // Add tag: the notice shows at once.
  await pick(/Sleep spindles/);
  await fromMore(page, "Add tag");
  const dialog = page.getByRole("dialog", { name: "Add a tag" });
  await dialog.getByRole("textbox", { name: "Tag" }).fill("slowtag");
  await dialog.getByRole("textbox", { name: "Tag" }).press("Enter");
  await expect(notice(page)).toContainText("Tagged 1 bookmark #slowtag", AT_ONCE);
  await expect(dialog).toBeHidden(AT_ONCE);
});

test("a Select many change the server refuses goes back, with a plain-English notice", async ({
  page,
}, info) => {
  await page.goto("/");
  await slowServer(page, { fail: true });
  await startSelecting(page, info.project.name === "phone");
  await row(page, /Gift ideas/).click();
  await fromMore(page, "Move to Trash");
  await expect(row(page, /Gift ideas/)).toHaveCount(0, AT_ONCE);
  await expect(notice(page)).toContainText("Try again", AFTER_SERVER);
  await expect(row(page, /Gift ideas/)).toBeVisible();
});

test.describe("phone", () => {
  test.skip(({ isMobile }) => !isMobile, "Long-press is for a finger.");

  test("the selection bar stays in reach on a short screen, where + New was", async ({ page }) => {
    await page.setViewportSize({ width: 412, height: 560 });
    await page.goto("/");
    await startSelecting(page, true);
    const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
    await expect(bar).toBeInViewport();
    // Nothing covers it: the tab bar is below it, and + New steps aside.
    await expect(bar.getByRole("button", { name: "Stop selecting" })).toBeVisible();
    await bar.getByRole("button", { name: "Stop selecting" }).click();
    await expect(bar).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^New: save/ })).toBeVisible();
  });

  test("a tap outside the ⋯ menu only closes it", async ({ page }) => {
    await page.goto("/");
    await startSelecting(page, true);
    const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
    await row(page, /hip mobility/).tap();
    const middle = async (l: ReturnType<typeof row>) => {
      const b = (await l.boundingBox())!;
      return [b.x + b.width / 4, b.y + b.height / 2] as const;
    };
    const archive = bar.getByRole("button", { name: "Archive" });
    // On Archive, and on another bookmark: neither may react.
    for (const under of [archive, row(page, /Quiet cafés/)]) {
      const at = await middle(under);
      await more(page).tap();
      await expect(page.getByRole("menu")).toBeVisible();
      await page.waitForTimeout(300);
      await page.touchscreen.tap(...at);
      await expect(page.getByRole("menu")).toHaveCount(0);
      await page.waitForTimeout(300);
      await expect(bar).toContainText("1 selected");
    }
    // The next tap counts again.
    await row(page, /Quiet cafés/).tap();
    await expect(bar).toContainText("2 selected");
  });

  test("long-press a bookmark selects it", async ({ page }) => {
    await page.goto("/");
    const target = row(page, /Quiet cafés/);
    const box = (await target.boundingBox())!;
    const at = { clientX: box.x + 20, clientY: box.y + box.height / 2, pointerType: "touch" };
    await target.dispatchEvent("pointerdown", { ...at, isPrimary: true, pointerId: 1 });
    await page.waitForTimeout(800);
    await target.dispatchEvent("pointerup", { ...at, isPrimary: true, pointerId: 1 });
    const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
    await expect(bar).toContainText("1 selected");
    await expect(target).toHaveAttribute("aria-pressed", "true");
    // It selects instead of opening the right-click menu or the bookmark.
    await expect(page.getByRole("menuitem")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Bookmark" })).toHaveCount(0);
  });
});

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "Shift-click, Ctrl-click and right-click are for a mouse.");

  test("starting to select closes the open bookmark, and Escape stops selecting", async ({
    page,
  }) => {
    await page.goto("/");
    await row(page, /hip mobility/).click();
    await expect(page.getByRole("region", { name: "Bookmark" })).toBeVisible();
    await startSelecting(page);
    await expect(page.getByRole("region", { name: "Bookmark" })).toHaveCount(0);
    const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
    await row(page, /Quiet cafés/).click();
    await expect(bar).toContainText("1 selected");
    await page.keyboard.press("Escape");
    await expect(bar).toHaveCount(0);
  });

  test("Ctrl-click starts selecting, Shift-click selects a range", async ({ page }) => {
    await page.goto("/");
    await row(page, /sourdough starter/).click({ modifiers: ["ControlOrMeta"] });
    const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
    await expect(bar).toContainText("1 selected");
    // From the starter (1st) to the cafés (4th): four in all.
    await row(page, /Quiet cafés/).click({ modifiers: ["Shift"] });
    await expect(bar).toContainText("4 selected");
    await expect(row(page, /Sleep spindles/)).toHaveAttribute("aria-pressed", "true");
    await expect(row(page, /Gift ideas/)).toHaveAttribute("aria-pressed", "false");
  });

  test("right-click a bookmark offers Add to category…", async ({ page }) => {
    await page.goto("/");
    await row(page, /hip mobility/).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Add to category…" }).click();
    const dialog = page.getByRole("dialog", { name: "Add to category" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();
  });
});
