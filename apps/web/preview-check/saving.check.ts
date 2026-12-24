import { join } from "node:path";
import { devices, expect, test, type Page } from "./diagnostics";
import { bookmarkActivity, readRows, resetTestUser, signInPath, useRealAi } from "./test-user";

/**
 * The saving slice on a real preview (Issue #5): sign in, "+ New" for a link,
 * a video, a note and a repeat, and details arriving without a reload. Also
 * opens and the Save history (Issue #16).
 * Screenshots go to results/screens for Claude and the owner to look at.
 */

const DETAILS_WAIT = 60_000;
const ARTICLE = "https://en.wikipedia.org/wiki/Bread";
const VIDEO = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
const REDDIT = "https://www.reddit.com/r/Sourdough/";
const SUGGEST_ARTICLE = "https://en.wikipedia.org/wiki/Sourdough";
/** How long the save sheet may take to show AI suggestions on the preview. */
const SUGGEST_WAIT = 45_000;
const REDDIT_POST = "https://www.reddit.com/r/Sourdough/comments/1abc23/my_first_loaf/";

const shot = (page: Page, name: string) =>
  page.screenshot({
    path: join(import.meta.dirname, "results/screens", `${name}.png`),
    fullPage: true,
  });

async function saveNew(page: Page, text: string) {
  await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "New" }).click();
  const dialog = page.getByRole("dialog", { name: "New" });
  const box = dialog.getByRole("textbox", { name: "Link or note" });
  // Bug #69: every opening starts empty.
  await expect(box).toHaveValue("");
  await box.fill(text);
  await dialog.getByRole("button", { name: "Save" }).click();
  // The box turns into the save sheet (spec 2.1); Done closes it.
  await expect(dialog.getByText("Saved to library")).toBeVisible({ timeout: 15_000 });
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
}

const rows = (page: Page) => page.getByRole("list", { name: "Bookmarks" }).getByRole("listitem");

test("saving works end to end on the preview", async ({ page, browser }) => {
  const ownerId = await resetTestUser();

  await test.step("sign in with a one-time link", async () => {
    await page.goto(await signInPath());
    await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
    await expect(page.getByText("Nothing saved yet")).toBeVisible();
  });

  await test.step("a link gets its title without a reload", async () => {
    await saveNew(page, `${ARTICLE}?utm_source=preview-check`);
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page).first()).toContainText(/Bread.*Wikipedia/, { timeout: DETAILS_WAIT });
  });

  await test.step("saving it again makes no copy, and adds the new note (#73)", async () => {
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("button", { name: "New" })
      .click();
    const dialog = page.getByRole("dialog", { name: "New" });
    await dialog
      .getByRole("textbox", { name: "Link or note" })
      .fill(`${ARTICLE}?utm_source=newsletter\nSecond look at the crumb`);
    await dialog.getByRole("button", { name: "Save" }).click();
    // The box stays as the save sheet of the bookmark already there (spec 1b,
    // SAVE-4), with the new words added after its note, never replacing it.
    await expect(dialog.getByRole("status")).toHaveText("Already in your library");
    await expect(dialog.getByRole("textbox", { name: "Note", exact: true })).toHaveValue(
      /Second look at the crumb/,
    );
    await dialog.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: "Open it" }).click();
    await expect(dialog).toBeHidden();
    await expect(rows(page)).toHaveCount(1);
  });

  await test.step("the repeat is in the Save history, and the open was counted (#16)", async () => {
    // "Open it" opened the bookmark: SAVE-8 and spec 6.2.
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: /Details/ }).click();
    const history = panel.getByRole("list", { name: "Save history" });
    await expect(history.getByRole("listitem")).toHaveCount(2);
    await expect(history.getByRole("listitem").first()).toContainText("Web app · first save");
    await expect(history.getByRole("listitem").nth(1)).toContainText("Web app");
    await shot(page, "save-history");
    // The open is counted in the background, so give it a moment.
    await expect.poll(async () => (await bookmarkActivity(ownerId, "%Bread%")).open_count).toBe(1);
    const before = await bookmarkActivity(ownerId, "%Bread%");
    expect(before.open_count).toBe(1);
    expect(before.last_opened_at).not.toBeNull();
    expect(before.events.map((e) => `${e.event} ${e.device}`)).toEqual(["saved web", "opened web"]);

    // Closing and opening it again counts a second open.
    await panel.getByRole("button", { name: "Close" }).click();
    await rows(page).first().getByRole("button").first().click();
    await expect(panel).toBeVisible();
    await expect.poll(async () => (await bookmarkActivity(ownerId, "%Bread%")).open_count).toBe(2);
    const after = await bookmarkActivity(ownerId, "%Bread%");
    expect(after.saved_at).toBe(before.saved_at);
    await panel.getByRole("button", { name: "Close" }).click();
  });

  await test.step("a YouTube video gets its title (#70)", async () => {
    await saveNew(page, VIDEO);
    await expect(rows(page)).toHaveCount(2);
    await expect(rows(page).filter({ hasText: "Never Gonna Give You Up" })).toHaveCount(1, {
      timeout: DETAILS_WAIT,
    });
  });

  await test.step("a note becomes a note titled by its first line", async () => {
    await saveNew(page, "Preview check note\nSecond line of the note");
    const note = rows(page).filter({ hasText: "Preview check note" });
    await expect(note).toHaveCount(1);
    // Bug #71: a note has nothing to fetch.
    await expect(note).not.toContainText("Getting details");
  });

  await test.step("search finds titles, notes and links (#5)", async () => {
    const search = page.getByRole("textbox", { name: "Search the library" });
    await search.fill("brea");
    await expect(page.getByText("1 bookmark for “brea”")).toBeVisible();
    await search.fill("crumb");
    await expect(page.getByText("1 bookmark for “crumb”")).toBeVisible();
    await search.fill("zzzqqq");
    await expect(page.getByText("Nothing found", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(page.getByText("3 bookmarks")).toBeVisible();
  });

  await test.step("Reddit links get a real title, never just “Reddit” (#72)", async () => {
    await saveNew(page, REDDIT);
    // A subreddit is named from its address, even when Reddit blocks servers.
    await expect(
      rows(page).filter({ has: page.getByText("r/Sourdough", { exact: true }) }),
    ).toHaveCount(1, { timeout: DETAILS_WAIT });

    await saveNew(page, REDDIT_POST);
    // A post gets Reddit's own title when the server may ask Reddit's oEmbed
    // address (it could on 2026-12-15), or else the title words from its
    // address. Which title it got is reported. The newest save is on top.
    await expect(rows(page)).toHaveCount(5);
    const post = rows(page).first();
    await expect(post).not.toContainText("Getting details", { timeout: DETAILS_WAIT });
    await expect(post).toContainText("r/Sourdough");
    const title = (await post.innerText()).split("\n")[0] ?? "";
    expect(title).not.toBe("Reddit");
    expect(title).not.toMatch(/^reddit\.com/);
    test.info().annotations.push({ type: "reddit", description: `post title: ${title}` });
    console.log(`Reddit post title: ${title}`);
  });

  // The real AI answers only on a Vercel preview; elsewhere the stand-in does.
  let realAi = false;
  let savedForAi = 0;

  await test.step("AI category suggestions arrive in the save sheet (spec 2.1, 4.4)", async () => {
    // The one step that may use the real AI; every other step gets the stand-in.
    realAi = await useRealAi(ownerId);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("button", { name: "New" })
      .click();
    const dialog = page.getByRole("dialog", { name: "New" });
    await dialog.getByRole("textbox", { name: "Link or note" }).fill(SUGGEST_ARTICLE);
    const saved = (savedForAi = Date.now());
    await dialog.getByRole("button", { name: "Save" }).click();
    const row = dialog.getByRole("list", { name: "Categories" });
    const suggested = row.getByRole("button", { name: /\(suggested\)$/ });
    // Details first, then the AI: a few seconds on a quiet preview.
    try {
      await expect(suggested.first()).toBeVisible({ timeout: SUGGEST_WAIT });
    } catch (error) {
      // Say why: a job still queued (the AI asked us to slow down, or a
      // retry), a job that failed, or an answer below the thresholds.
      const jobs = (await readRows(ownerId, "jobs")).filter((j) =>
        ["fetch_details", "suggest_categories"].includes(String(j.type)),
      );
      const asked = await readRows(ownerId, "ai_suggestions");
      console.log(
        "No suggestion arrived. Jobs:",
        JSON.stringify(
          jobs.map(({ type, status, attempts, run_after, last_error }) => ({
            type,
            status,
            attempts,
            run_after,
            last_error,
          })),
        ),
        "Suggestions stored:",
        asked.length,
      );
      throw error;
    }
    const seconds = ((Date.now() - saved) / 1000).toFixed(1);
    test
      .info()
      .annotations.push({ type: "suggestions", description: `arrived after ${seconds} s` });
    console.log(`Suggestions arrived after ${seconds} s`);
    await expect(row).not.toContainText("Inbox");
    // This save's suggestions only: earlier steps' came from the stand-in.
    const models = (await readRows(ownerId, "ai_suggestions"))
      .filter((r) => Date.parse(String(r.created_at)) >= saved - 2_000)
      .map((r) => String(r.model));
    expect(models.length, "suggestions stored").toBeGreaterThan(0);
    if (realAi) {
      expect(models, "answered by the real AI, not the stand-in").not.toContain("stand-in");
    }
    await shot(page, "save-sheet-suggestions");
    const name = (await suggested.first().getAttribute("aria-label")) ?? "";
    await suggested.first().click();
    // Added: the chip now has a × to remove it, and no longer says suggested.
    const label = name.replace(/^Add (new category )?/, "").replace(/ \(suggested\)$/, "");
    await expect(row.getByRole("button", { name: `Remove ${label}` })).toBeVisible({
      timeout: 15_000,
    });
    await shot(page, "save-sheet-added");
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(dialog).toBeHidden();
  });

  await test.step("AI tags are added to the same save (spec 4.3)", async () => {
    // Same save as the step before, the only one the real AI answers: its
    // suggest_tags job runs right after the category suggestions.
    let all: Record<string, unknown>[] = [];
    let links: Record<string, unknown>[] = [];
    let savedId = "";
    await expect
      .poll(
        async () => {
          all = (await readRows(ownerId, "bookmark_tags")).filter((l) => l.added_by === "ai");
          // Only this save's tags: an earlier save's late tag job can land
          // after it, on a bookmark the Details check below doesn't open.
          if (!savedId) {
            const saved = (await readRows(ownerId, "bookmarks")).find((b) =>
              String(b.normalized_url).includes("wikipedia.org/wiki/Sourdough"),
            );
            savedId = saved ? String(saved.id) : "";
          }
          links = all.filter(
            (l) =>
              l.bookmark_id === savedId &&
              (realAi
                ? l.model !== "stand-in"
                : Date.parse(String(l.created_at)) >= savedForAi - 2_000),
          );
          return links.length;
        },
        { timeout: SUGGEST_WAIT },
      )
      .toBeGreaterThan(0)
      .catch(async (error: unknown) => {
        const jobs = (await readRows(ownerId, "jobs")).filter((j) => j.type === "suggest_tags");
        console.log(
          "No AI tag arrived. Jobs:",
          JSON.stringify(
            jobs.map(({ status, attempts, last_error }) => ({ status, attempts, last_error })),
          ),
        );
        throw error;
      });
    const byBookmark = new Map<string, Record<string, unknown>[]>();
    for (const l of all) {
      const key = String(l.bookmark_id);
      byBookmark.set(key, [...(byBookmark.get(key) ?? []), l]);
    }
    // TAG-2: at most 4 AI tags on one bookmark.
    for (const list of byBookmark.values()) expect(list.length).toBeLessThanOrEqual(4);
    const names = new Map((await readRows(ownerId, "tags")).map((t) => [t.id, String(t.name)]));
    const tagged = links.map((l) => names.get(l.tag_id) ?? "?").join(", ");
    test.info().annotations.push({ type: "ai tags", description: tagged });
    console.log(`AI tags: ${tagged}`);
    // They show on the Details tab with the ✨ mark, each with a ×. Open this
    // very bookmark by its address: other Sourdough bookmarks have AI tags too.
    await page.goto(`/?open=${savedId}`);
    const panel = page.getByRole("region", { name: "Bookmark" });
    await expect(panel).toContainText("Sourdough");
    const details = panel.getByRole("tab", { name: /Details/ });
    await details.click();
    await expect(details).toHaveAttribute("aria-selected", "true");
    const tags = panel.getByRole("list", { name: "Tags", exact: true });
    await expect(tags.getByRole("img", { name: "Added by AI" }).first()).toBeVisible();
    // Opening a bookmark also updates the address; let that settle first.
    await page.waitForTimeout(1_000);
    await expect(tags.getByRole("img", { name: "Added by AI" }).first()).toBeVisible();
    await shot(page, "ai-tags-details");
  });

  await test.step("screenshots", async () => {
    await page.reload();
    await shot(page, "desktop-library");
    const phone = await browser.newContext({
      ...devices["Pixel 7"],
      storageState: await page.context().storageState(),
      extraHTTPHeaders: test.info().project.use.extraHTTPHeaders,
    });
    const phonePage = await phone.newPage();
    await phonePage.goto("/");
    await shot(phonePage, "phone-library");
    await phone.close();
  });
});
