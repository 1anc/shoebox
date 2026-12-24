import { expect, test, type Page } from "@playwright/test";
import { AT_ONCE, SLOW, slowServer } from "./support/instant";

// The Trash count in the Library's ⋯ menu changes the moment something goes to
// Trash or comes back, while the server is still saving it (Issue 164,
// architecture pattern 14).

test.beforeEach(async ({ page, context }) => {
  await page.route(/^https:\/\/(?!localhost)/, (route) => route.abort());
  await context.addCookies([
    { name: "shoebox-test", value: crypto.randomUUID(), url: "http://localhost:3100" },
  ]);
});

const list = (page: Page) => page.getByRole("list", { name: "Bookmarks" });
const inTrash = (page: Page) => page.getByRole("list", { name: "In Trash" });
const notice = (page: Page) => page.getByRole("status").and(page.locator("[aria-live]"));
const undo = (page: Page) => notice(page).getByRole("button", { name: "Undo" }).click();
const count = (page: Page) =>
  page.getByRole("menuitem", { name: /^Trash/ }).locator("[data-slot=dropdown-menu-shortcut]");

/** Opens the Library's ⋯ menu and checks its Trash count, at once. */
async function expectCount(page: Page, n: number) {
  await page.getByRole("button", { name: "More for the Library" }).click();
  await expect(count(page)).toHaveText(String(n), AT_ONCE);
  await page.keyboard.press("Escape");
  await expect(count(page)).toHaveCount(0);
}

/** Every number the open menu shows until all the answers are in. */
async function countsUntilSaved(page: Page, changes: number) {
  await page.getByRole("button", { name: "More for the Library" }).click();
  const seen = await count(page).evaluate(
    (el, ms) =>
      new Promise<string[]>((resolve) => {
        const all = [el.textContent ?? ""];
        const watch = setInterval(() => {
          const now = el.textContent ?? "";
          if (now !== all.at(-1)) all.push(now);
        }, 10);
        setTimeout(() => {
          clearInterval(watch);
          resolve(all);
        }, ms);
      }),
    SLOW * changes + 1000,
  );
  await page.keyboard.press("Escape");
  return seen;
}

async function trashOne(page: Page, title: RegExp) {
  await list(page).getByRole("button", { name: title }).click();
  await page
    .getByRole("region", { name: "Bookmark" })
    .getByRole("button", { name: "More" })
    .click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await expect(notice(page)).toContainText("Moved to Trash", AT_ONCE);
}

async function trashFood(page: Page) {
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: /^Food/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Trash…" }).click();
  await page.getByRole("button", { name: "Move to Trash" }).click();
  await expect(notice(page)).toContainText("“Food” moved to Trash", AT_ONCE);
}

/**
 * Back to the Library without a reload, which would read the count afresh. The
 * app opens another place only once the answers it waits for are in.
 */
async function toLibrary(page: Page, waitingFor = 0) {
  await page
    .getByRole("link", { name: /^Library/ })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByRole("button", { name: "More for the Library" })).toBeVisible({
    timeout: SLOW * waitingFor + 5000,
  });
}

test("moving bookmarks to Trash, and Undo, change the count at once", async ({ page }) => {
  await page.goto("/");
  await expectCount(page, 0);
  await slowServer(page);
  await trashOne(page, /hip mobility/);
  await expectCount(page, 1);
  await trashOne(page, /Quiet cafés/);
  await expectCount(page, 2);
  await undo(page);
  // On the phone, Undo opens the bookmark again, over the list.
  const panel = page.getByRole("region", { name: "Bookmark" });
  if (await panel.isVisible()) await panel.getByRole("button", { name: "Close" }).click();
  await expectCount(page, 1);
  // It stays right as the answers come in: never a jump up or back.
  expect(await countsUntilSaved(page, 3)).toEqual(["1"]);
  await page.reload();
  await expectCount(page, 1);
});

test("Select many counts every bookmark at once, and Undo takes them all off", async ({ page }) => {
  await page.goto("/");
  await slowServer(page);
  await page.getByRole("button", { name: "More for the Library" }).click();
  await page.getByRole("menuitem", { name: "Select many" }).click();
  await list(page)
    .getByRole("button", { name: /hip mobility/ })
    .click();
  await list(page)
    .getByRole("button", { name: /Quiet cafés/ })
    .click();
  const bar = page.getByRole("toolbar", { name: "Selected bookmarks" });
  await bar.getByRole("button", { name: "Move to Trash" }).click();
  await expect(notice(page)).toContainText("Moved 2 bookmarks to Trash", AT_ONCE);
  await expectCount(page, 2);
  await undo(page);
  await expectCount(page, 0);
  expect(await countsUntilSaved(page, 2)).toEqual(["0"]);
});

test("a change the server refuses puts the count back", async ({ page }) => {
  await page.goto("/");
  await slowServer(page, { fail: true });
  await trashOne(page, /hip mobility/);
  await expectCount(page, 1);
  expect(await countsUntilSaved(page, 1)).toEqual(["1", "0"]);
  await expect(notice(page)).toContainText("Couldn't save that change");
});

test("Move to Trash on a link just saved with + New counts at once", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^New/ }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New" });
  await dialog.getByRole("textbox").first().fill("https://breadblog.example/levain");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toContainText("Saved to library");
  await slowServer(page);
  await dialog.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await expect(notice(page)).toContainText("Moved to Trash", AT_ONCE);
  await expectCount(page, 1);
  await undo(page);
  await expectCount(page, 0);
});

test("Move to Trash in + New takes a link saved before out of the list at once", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^New/ }).filter({ visible: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "New" });
  await dialog
    .getByRole("textbox")
    .first()
    .fill("https://www.theperfectloaf.com/keeping-a-starter/");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toContainText("Already in your library");
  await slowServer(page);
  await dialog.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Move to Trash" }).click();
  await expect(notice(page)).toContainText("Moved to Trash", AT_ONCE);
  const row = page.getByRole("button", { name: /sourdough starter/ });
  await expect(list(page)).toBeVisible();
  await expect(row).toHaveCount(0, AT_ONCE);
  await expectCount(page, 1);
  await undo(page);
  await expect(row).toBeVisible(AT_ONCE);
  await expectCount(page, 0);
});

test.describe("categories (desktop sidebar)", () => {
  test.skip(({ isMobile }) => isMobile, "The sidebar is desktop only (spec 1b).");

  test("a category counts as one item with its subcategories, next to a bookmark", async ({
    page,
  }) => {
    await page.goto("/");
    await slowServer(page);
    await trashOne(page, /hip mobility/);
    await trashFood(page);
    await expectCount(page, 2);
    await undo(page);
    await expectCount(page, 1);
    expect(await countsUntilSaved(page, 3)).toEqual(["1"]);
  });
});

test.describe("on the Trash screen", () => {
  test("Restore and its Undo show at once, and the count follows", async ({ page }) => {
    await page.goto("/");
    await trashOne(page, /hip mobility/);
    await page.goto("/trash");
    await slowServer(page);
    await inTrash(page).getByRole("button", { name: "Restore" }).click();
    await expect(notice(page)).toContainText("Restored “10-minute hip mobility", AT_ONCE);
    await expect(page.getByText("Trash is empty")).toBeVisible(AT_ONCE);
    await undo(page);
    await expect(inTrash(page)).toContainText("hip mobility", AT_ONCE);
    await inTrash(page).getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText("Trash is empty")).toBeVisible(AT_ONCE);
    await toLibrary(page, 3);
    await expectCount(page, 0);
  });

  test("a Restore the server refuses puts the row and the count back", async ({ page }) => {
    await page.goto("/");
    await trashOne(page, /hip mobility/);
    await page.goto("/trash");
    await slowServer(page, { fail: true });
    await inTrash(page).getByRole("button", { name: "Restore" }).click();
    await expect(page.getByText("Trash is empty")).toBeVisible(AT_ONCE);
    await expect(notice(page)).toContainText("Couldn't save that change", { timeout: SLOW + 3000 });
    await expect(inTrash(page)).toContainText("hip mobility");
    await toLibrary(page);
    await expectCount(page, 1);
  });

  test("Delete forever counts down before its notice has gone, and Undo counts back up", async ({
    page,
  }) => {
    await page.clock.install();
    await page.goto("/");
    await trashOne(page, /hip mobility/);
    await trashOne(page, /Quiet cafés/);
    await page.goto("/trash");
    const forever = async () => {
      await inTrash(page)
        .getByRole("button", { name: /More for 10-minute/ })
        .click();
      await page.getByRole("menuitem", { name: "Delete forever" }).click();
      await expect(notice(page)).toContainText("Deleted forever", AT_ONCE);
    };
    await forever();
    await toLibrary(page);
    await expectCount(page, 1);
    // Back in Trash the row is still gone, like the count says.
    await page.getByRole("button", { name: "More for the Library" }).click();
    await page.getByRole("menuitem", { name: /^Trash/ }).click();
    await expect(page.getByText("1 item, newest first")).toBeVisible();
    await undo(page);
    await expect(page.getByText("2 items, newest first")).toBeVisible(AT_ONCE);
    await toLibrary(page);
    await expectCount(page, 2);
    // Again, and this time the notice runs out: the delete is sent, slowly.
    await page.getByRole("button", { name: "More for the Library" }).click();
    await page.getByRole("menuitem", { name: /^Trash/ }).click();
    await forever();
    await toLibrary(page);
    await slowServer(page);
    await page.clock.fastForward(16_000);
    await expect(notice(page)).not.toContainText("Deleted forever");
    expect(await countsUntilSaved(page, 1)).toEqual(["1"]);
  });

  // Found in review: the notice for A's failure replaced B's, which deleted B at once.
  test("a refused Delete forever leaves the next one its Undo, then says what went wrong", async ({
    page,
  }) => {
    await page.goto("/");
    await trashOne(page, /hip mobility/);
    await trashOne(page, /Quiet cafés/);
    await page.goto("/trash");
    await slowServer(page, { fail: true });
    const deletes: string[] = [];
    page.on("request", (r) => {
      if (r.headers()["next-action"]) deletes.push(r.postData() ?? "");
    });
    const forever = async (name: RegExp) => {
      await inTrash(page).getByRole("button", { name }).click();
      await page.getByRole("menuitem", { name: "Delete forever" }).click();
    };
    await forever(/More for 10-minute/);
    await forever(/More for Quiet cafés/);
    await expect(page.getByText("Trash is empty")).toBeVisible(AT_ONCE);
    // The first is refused: its row is back. The second still has its Undo.
    await expect(inTrash(page)).toContainText("hip mobility", { timeout: SLOW + 3000 });
    await expect(inTrash(page)).not.toContainText("Quiet cafés");
    await page.waitForTimeout(500);
    await expect(notice(page)).toContainText("Deleted forever");
    expect(deletes).toHaveLength(1);
    await undo(page);
    await expect(inTrash(page)).toContainText("Quiet cafés", AT_ONCE);
    await expect(notice(page)).toContainText("Couldn't delete it", AT_ONCE);
    await page.reload();
    await expect(page.getByText("2 items, newest first")).toBeVisible();
    expect(deletes).toHaveLength(1);
  });

  test("a row Undo just put back can be deleted forever only once it is saved", async ({
    page,
  }) => {
    await page.goto("/");
    await trashOne(page, /hip mobility/);
    await page.goto("/trash");
    await slowServer(page);
    await inTrash(page).getByRole("button", { name: "Restore" }).click();
    await undo(page);
    await inTrash(page)
      .getByRole("button", { name: /More for 10-minute/ })
      .click();
    const forever = page.getByRole("menuitem", { name: "Delete forever" });
    await expect(forever).toBeDisabled(AT_ONCE);
    await expect(forever).toBeEnabled({ timeout: SLOW * 2 + 3000 });
  });

  test("a category is one item to restore, and Empty Trash takes it too", async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "Categories go to Trash from the desktop sidebar here.");
    await page.goto("/");
    await trashFood(page);
    await trashOne(page, /hip mobility/);
    await page.goto("/trash");
    await slowServer(page);
    await inTrash(page)
      .getByRole("listitem")
      .filter({ hasText: "Food" })
      .getByRole("button", { name: "Restore" })
      .click();
    await expect(notice(page)).toContainText("Restored “Food” and its subcategories", AT_ONCE);
    await expect(page.getByText("1 item, newest first")).toBeVisible(AT_ONCE);
    await undo(page);
    await expect(page.getByText("2 items, newest first")).toBeVisible(AT_ONCE);
    await page.waitForTimeout(SLOW * 2 + 500);
    await page.getByRole("button", { name: "Empty Trash" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Empty Trash" }).click();
    await toLibrary(page);
    await expectCount(page, 0);
    // The next notice sends the emptying.
    await trashOne(page, /Quiet cafés/);
    await expectCount(page, 1);
    expect(await countsUntilSaved(page, 2)).toEqual(["1"]);
    await page.reload();
    await expectCount(page, 1);
  });

  // Found in review: the second press replaced the first notice, which deleted at once.
  for (const how of ["a double-click", "a held Enter key"] as const)
    test(`${how} on Empty Trash still leaves its Undo`, async ({ page }) => {
      await page.goto("/");
      await trashOne(page, /hip mobility/);
      await page.goto("/trash");
      let sent = 0;
      page.on("request", (r) => {
        if (r.headers()["next-action"]) sent += 1;
      });
      await page.getByRole("button", { name: "Empty Trash" }).click();
      const button = page.getByRole("dialog").getByRole("button", { name: "Empty Trash" });
      if (how === "a double-click") await button.dblclick();
      else {
        await button.focus();
        for (let i = 0; i < 4; i++) await page.keyboard.down("Enter");
        await page.keyboard.up("Enter");
      }
      await expect(notice(page)).toContainText("Trash emptied");
      await page.waitForTimeout(500);
      expect(sent).toBe(0);
      await undo(page);
      await expect(page.getByText("1 item, newest first")).toBeVisible(AT_ONCE);
      await page.reload();
      await expect(page.getByText("1 item, newest first")).toBeVisible();
    });

  // Found in review: a refused Restore came back only to be emptied with the rest.
  test("Empty Trash waits while a Restore is saving, so a refused one isn't emptied too", async ({
    page,
  }) => {
    await page.goto("/");
    await trashOne(page, /hip mobility/);
    await trashOne(page, /Quiet cafés/);
    await page.goto("/trash");
    const empty = page.getByRole("button", { name: "Empty Trash" });
    await expect(empty).toBeEnabled();
    await slowServer(page, { fail: true });
    await inTrash(page)
      .getByRole("listitem")
      .filter({ hasText: "hip mobility" })
      .getByRole("button", { name: "Restore" })
      .click();
    await expect(empty).toBeDisabled(AT_ONCE);
    await expect(inTrash(page)).toContainText("hip mobility", { timeout: SLOW + 3000 });
    await expect(empty).toBeEnabled();
    await empty.click();
    await expect(page.getByRole("dialog", { name: "Delete 2 items forever?" })).toBeVisible();
  });

  test("Empty Trash shows 0 at once, then counts what comes after it", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/");
    await trashOne(page, /hip mobility/);
    await trashOne(page, /Quiet cafés/);
    await page.goto("/trash");
    await slowServer(page);
    await page.getByRole("button", { name: "Empty Trash" }).click();
    await page
      .getByRole("dialog", { name: "Delete 2 items forever?" })
      .getByRole("button", { name: "Empty Trash" })
      .click();
    await expect(page.getByText("Trash is empty")).toBeVisible(AT_ONCE);
    await toLibrary(page);
    await expectCount(page, 0);
    // A new notice replaces "Trash emptied", so the emptying is sent first.
    await trashOne(page, /Sleep spindles/);
    await expectCount(page, 1);
    const seen = await countsUntilSaved(page, 2);
    expect(seen.at(-1)).toBe("1");
    // On the phone, closing the bookmark lets both changes go out together
    // (Issue 168), so an answer from before the emptying can show for a moment.
    if (!isMobile) expect(seen).toEqual(["1"]);
  });

  test("an Empty Trash the server refuses brings the rows and the count back", async ({ page }) => {
    await page.clock.install();
    await page.goto("/");
    await trashOne(page, /hip mobility/);
    await page.goto("/trash");
    await slowServer(page, { fail: true });
    await page.getByRole("button", { name: "Empty Trash" }).click();
    await page
      .getByRole("dialog", { name: "Delete 1 item forever?" })
      .getByRole("button", { name: "Empty Trash" })
      .click();
    await toLibrary(page);
    await expectCount(page, 0);
    await page.clock.fastForward(16_000);
    await expect(notice(page)).toContainText("Couldn't empty Trash", { timeout: SLOW + 3000 });
    await expectCount(page, 1);
  });
});
