import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import type { BrowserContext, Page, Worker } from "@playwright/test";
import { ADDRESS, expect, test } from "./fixtures";

/** Opens the popup as a tab of its own, saving the page in `tab`. */
async function openPopup(
  context: BrowserContext,
  extensionId: string,
  background: Worker,
  tab: Page,
) {
  const tabId = await background.evaluate(
    async (url) => (await chrome.tabs.query({ url }))[0]?.id,
    tab.url(),
  );
  const popup = await context.newPage();
  await popup.goto(`chrome-extension://${extensionId}/src/popup/popup.html?tabId=${tabId}`);
  return popup;
}

/**
 * Clicks a popup button that closes the popup (Done, ×). The popup can close
 * before the click finishes, which Playwright reports as an error; that's
 * only a problem if the popup stays open.
 */
async function clickClosing(popup: Page, name: string, role: "button" | "menuitem" = "button") {
  const closed = popup.waitForEvent("close");
  await popup
    .getByRole(role, { name })
    .click()
    .catch((error: unknown) => {
      if (!popup.isClosed()) throw error;
    });
  await closed;
}

/** Connects the extension through the stand-in connect page (spec 10). */
async function connect(context: BrowserContext, extensionId: string, background: Worker) {
  const blank = await context.newPage();
  await blank.goto(`${ADDRESS}/page/new`);
  const popup = await openPopup(context, extensionId, background, blank);
  await expect(popup.getByRole("heading", { name: "Connect to Shoebox" })).toBeVisible();
  await popup.getByLabel("Shoebox address").fill(ADDRESS);
  const connectTab = context.waitForEvent("page", (p) => p.url().includes("/extension/connect"));
  await popup.getByRole("button", { name: "Connect" }).click();
  const page = await connectTab;
  await page.waitForLoadState();
  await page.getByRole("button", { name: "Connect" }).click();
  await expect(page.getByText("Extension connected")).toBeVisible();
  await blank.close();
  await page.close();
}

const badgeOf = (background: Worker, url: string) =>
  background.evaluate(async (url) => {
    const [tab] = await chrome.tabs.query({ url });
    return chrome.action.getBadgeText({ tabId: tab!.id! });
  }, url);

test("EXT-1: the popup saves the current page at once, with the note typed", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);

  const started = Date.now();
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  expect(Date.now() - started).toBeLessThan(1000);
  expect(shoebox.calls.find((c) => c.path === "/api/extension/save")?.body).toMatchObject({
    url: `${ADDRESS}/page/new`,
    title: "Page new",
  });

  await popup.getByLabel("What caught your eye?").fill("The bit about starters");
  await clickClosing(popup, "Done");
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/note")?.body)
    .toMatchObject({ id: "bm-1", note: "The bit about starters" });
});

// Spec 2.2: the popup shows the same fields as the phone's save sheet.
test("the popup's categories are ticked and added with Done; a saved page's start ticked", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  // The extension keeps its own copy of the categories, so the popup shows them at once.
  await expect
    .poll(() =>
      background.evaluate(async () => !!(await chrome.storage.local.get("categories")).categories),
    )
    .toBe(true);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await popup.getByRole("button", { name: "Travel" }).click();
  await expect(popup.getByRole("button", { name: "Travel" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await clickClosing(popup, "Done");
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/bookmark-categories")?.body)
    .toEqual({ id: "bm-1", categoryIds: ["cat-travel"] });

  // Saved before: the categories it's already in start ticked (SAVE-4).
  const again = await openPopup(context, extensionId, background, tab);
  await expect(again.getByRole("button", { name: "Recipes" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

// Issue 135: only the list scrolls, so a long one never takes the search box or Done away.
test("Browse all with 160 categories keeps the search box and Done in view", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  for (let i = 0; i < 40; i++) {
    shoebox.moreCategories.push({ id: `t${i}`, name: `Topic ${i}`, parent_id: null, icon: "" });
    for (let j = 0; j < 3; j++)
      shoebox.moreCategories.push({
        id: `t${i}-${j}`,
        name: `Topic ${i} part ${j}`,
        parent_id: `t${i}`,
        icon: "",
      });
  }
  await connect(context, extensionId, background);
  await expect
    .poll(() =>
      background.evaluate(async () => !!(await chrome.storage.local.get("categories")).categories),
    )
    .toBe(true);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);
  const popup = await openPopup(context, extensionId, background, tab);
  await popup.setViewportSize({ width: 380, height: 600 });
  // Nothing but the list scrolls: no stray scrollbar around the categories.
  const stray = () =>
    popup
      .locator("section", { has: popup.getByRole("heading", { name: "Categories" }) })
      .evaluate((el) => {
        const scrolls = (box: Element) =>
          getComputedStyle(box).overflowY === "auto" &&
          (box.scrollHeight > box.clientHeight || box.scrollWidth > box.clientWidth);
        const list = el.querySelector("[data-slot=category-picker-list]")!;
        return { around: scrolls(el), sideways: list.scrollWidth > list.clientWidth };
      });
  expect(await stray()).toEqual({ around: false, sideways: false });
  await popup.getByRole("button", { name: "Browse all" }).click();
  expect(await stray()).toEqual({ around: false, sideways: false });
  const list = popup.getByRole("list", { name: "All categories" });
  await list.getByRole("button", { name: "Expand Topic 0" }).click();
  await list.getByRole("listitem").last().scrollIntoViewIfNeeded();
  await expect(list.getByRole("listitem").last()).toBeInViewport({ ratio: 1 });
  await expect(popup.getByLabel("Search all categories")).toBeInViewport({ ratio: 1 });
  await expect(popup.getByRole("button", { name: "Back to the short list" })).toBeInViewport({
    ratio: 1,
  });
  await expect(popup.getByRole("button", { name: "Done" })).toBeInViewport({ ratio: 1 });
  if (process.env.SHOTS) await popup.screenshot({ path: `${process.env.SHOTS}/popup.png` });
});

// Bug #132: the note box and Done waited for Shoebox's answer.
test("the popup can be used before Shoebox answers (EXT-1)", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  shoebox.setSaveDelay(3000);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);
  const started = Date.now();
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  const box = popup.getByLabel("What caught your eye?");
  await expect(box).toBeEnabled();
  await box.fill("Typed straight away");
  expect(Date.now() - started).toBeLessThan(1000);
  await clickClosing(popup, "Done");
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/note")?.body, {
      timeout: 10_000,
    })
    .toMatchObject({ note: "Typed straight away" });
});

test("EXT-2: the toolbar shows a mark on already-saved pages", async ({
  context,
  background,
  extensionId,
}) => {
  await connect(context, extensionId, background);
  const old = await context.newPage();
  await old.goto(`${ADDRESS}/page/old`);
  await expect.poll(() => badgeOf(background, old.url())).toBe("✓");

  const fresh = await context.newPage();
  await fresh.goto(`${ADDRESS}/page/new`);
  await expect.poll(() => badgeOf(background, fresh.url())).toBe("");
  // Saving it puts the mark on at once.
  const popup = await openPopup(context, extensionId, background, fresh);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await expect.poll(() => badgeOf(background, fresh.url())).toBe("✓");
});

test("an already-saved page shows when it was first saved and its note", async ({
  context,
  background,
  extensionId,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/old`);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByText("Already saved")).toBeVisible();
  await expect(popup.getByText("first on 1 Dec 2026")).toBeVisible();
  await expect(popup.getByText("An earlier note")).toBeVisible();
});

/** Stops the extension's background, as Vivaldi does while a popup is open (bug #132). */
async function stopBackground(popup: Page, shoebox: { calls: { path: string }[] }) {
  // Wait until Shoebox has answered the save, so the stop doesn't cut it off.
  await expect.poll(() => shoebox.calls.some((c) => c.path === "/api/extension/save")).toBe(true);
  const cdp = await popup.context().newCDPSession(popup);
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.stopAllWorkers");
  await cdp.detach();
}

// Bug #132: "Attempting to use a disconnected port object" after Vivaldi stopped the background.
test("Done still adds the note after the background was stopped", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  const errors: string[] = [];
  popup.on("pageerror", (error) => errors.push(error.message));
  await stopBackground(popup, shoebox);
  await popup.getByLabel("What caught your eye?").fill("Kept after a restart");
  await clickClosing(popup, "Done");
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/note")?.body)
    .toMatchObject({ id: "bm-1", note: "Kept after a restart" });
  expect(errors).toEqual([]);
});

test("× still takes the save back after the background was stopped", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await stopBackground(popup, shoebox);
  await popup.getByRole("button", { name: "More" }).click();
  await clickClosing(popup, "Move to Trash", "menuitem");
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/cancel")?.body)
    .toMatchObject({ id: "bm-1" });
});

test("Cancel (×) takes a new save back (SAVE-6)", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await popup.getByRole("button", { name: "More" }).click();
  await clickClosing(popup, "Move to Trash", "menuitem");
  await expect
    .poll(() => {
      const save = shoebox.calls.find((c) => c.path === "/api/extension/save");
      const cancel = shoebox.calls.find((c) => c.path === "/api/extension/cancel");
      const clientSaveId = (save?.body as { clientSaveId?: string } | undefined)?.clientSaveId;
      const body = cancel?.body as { id?: string; clientSaveId?: string } | undefined;
      // The save taken back is the one this popup made.
      return (
        body && { id: body.id, sameSave: !!clientSaveId && body.clientSaveId === clientSaveId }
      );
    })
    .toEqual({ id: "bm-1", sameSave: true });
  // The page isn't saved any more, so the toolbar shows no ✓.
  await expect.poll(() => badgeOf(background, tab.url())).toBe("");
});

test("a save made while Shoebox can't be reached is sent later, with its note", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);
  shoebox.setOffline(true);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved, waiting to send");
  await popup.getByLabel("What caught your eye?").fill("For later");
  await clickClosing(popup, "Done");

  shoebox.setOffline(false);
  // Waiting saves are sent every minute, and whenever the popup opens.
  const other = await context.newPage();
  await other.goto(`${ADDRESS}/page/old`);
  await openPopup(context, extensionId, background, other);
  await expect
    .poll(
      () =>
        shoebox.calls.find(
          (c) =>
            c.path === "/api/extension/save" &&
            (c.body as { note?: string } | null)?.note === "For later",
        )?.body,
    )
    .toMatchObject({ url: `${ADDRESS}/page/new`, note: "For later" });
});

test("the extension's calls carry the site's cookies (needed on Vercel previews)", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/links")?.cookie)
    .toContain("preview_pass=yes");
});

test("Open library keeps the save and opens Shoebox (spec 2.2)", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await popup.getByLabel("What caught your eye?").fill("Read later");
  // The page tab is a Shoebox tab here, so it's the one brought forward.
  await tab.goto("about:blank");
  const library = context.waitForEvent("page");
  await popup.getByRole("button", { name: "More" }).click();
  await popup
    .getByRole("menuitem", { name: "Open library" })
    .click()
    .catch(() => {});
  await expect(await library).toHaveURL(`${ADDRESS}/`);
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/note")?.body)
    .toMatchObject({ id: "bm-1", note: "Read later" });
});

// A made-up Reddit post page (tests/fixtures/reddit), with one "more replies"
// loader that adds a comment when clicked, like Reddit's own page does.
const REDDIT_POST = "https://www.reddit.com/r/Sourdough/comments/abc123/my_first_sourdough_loaf/";
const redditPage = readFileSync(
  new URL("../../../tests/fixtures/reddit/post.html", import.meta.url),
  "utf8",
).replace(
  "</shreddit-comment-tree>",
  `<faceplate-partial loading="action" src="/svc/shreddit/more-comments/x"><button>1 more reply</button></faceplate-partial>
  </shreddit-comment-tree>
  <script>
    document.querySelector("faceplate-partial button").addEventListener("click", () => {
      const more = document.createElement("shreddit-comment");
      for (const [k, v] of Object.entries({ thingid: "t1_c7", parentid: "t1_c4", author: "hidden", score: "5", depth: "1" })) more.setAttribute(k, v);
      more.innerHTML = '<div slot="comment"><p>I was hidden</p></div>';
      document.querySelector("shreddit-comment-tree").append(more);
      // Like Reddit's own loader, it's replaced by what it loaded.
      document.querySelector("faceplate-partial").remove();
    });
  </script>`,
);

test("saving a Reddit post sends its comments, hidden replies included (spec 3)", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  test.slow();
  await connect(context, extensionId, background);
  await context.route("https://www.reddit.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: redditPage }),
  );
  const tab = await context.newPage();
  await tab.goto(REDDIT_POST);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/reddit")?.body, {
      timeout: 30_000,
    })
    .toMatchObject({
      id: "bm-1",
      capture: {
        post: { redditId: "abc123", title: "My first sourdough loaf", subreddit: "r/Sourdough" },
      },
    });
  const sent = shoebox.calls.find((c) => c.path === "/api/extension/reddit")!.body as {
    capture: { comments: { id: string; body: string }[] };
  };
  expect(sent.capture.comments.map((c) => c.id)).toEqual([
    "c1",
    "c2",
    "c3",
    "c4",
    "c5",
    "c7",
    "c6",
  ]);
  expect(sent.capture.comments.find((c) => c.id === "c7")?.body).toBe("I was hidden");
  // The popup, still open, says how many were kept (spec 3).
  await expect(popup.getByText("Saved 7 comments.")).toBeVisible();
  // The page wasn't moved.
  expect(await tab.evaluate(() => window.scrollY)).toBe(0);
});

// Seen in Vivaldi (Dec 19): opening every loader at once made Reddit say
// "You've been rate limited". Loaders start a couple at a time, speed up
// while Reddit answers, and one Reddit didn't answer is tried once more.
test("a Reddit post's hidden replies are opened gently, and retried once", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  test.slow();
  await connect(context, extensionId, background);
  const loaders = Array.from(
    { length: 8 },
    (_, i) =>
      `<faceplate-partial loading="action" src="/svc/shreddit/more-comments/m${i}"><button>${i + 1} more replies</button></faceplate-partial>`,
  ).join("");
  const page = readFileSync(
    new URL("../../../tests/fixtures/reddit/post.html", import.meta.url),
    "utf8",
  ).replace(
    "</shreddit-comment-tree>",
    `${loaders}</shreddit-comment-tree>
    <script>
      window.clicks = [];
      for (const b of document.querySelectorAll("faceplate-partial button")) {
        let tries = 0;
        b.addEventListener("click", () => {
          window.clicks.push(performance.now());
          tries += 1;
          // The first loader fails once (Reddit didn't answer), the rest load.
          if (b.textContent !== "1 more replies" || tries > 1) b.closest("faceplate-partial").remove();
        });
      }
    </script>`,
  );
  await context.route("https://www.reddit.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: page }),
  );
  const tab = await context.newPage();
  await tab.goto(REDDIT_POST);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await expect.poll(() => badgeOf(background, REDDIT_POST)).toBe("");
  await expect
    .poll(() => shoebox.calls.some((c) => c.path === "/api/extension/reddit"), { timeout: 60_000 })
    .toBe(true);
  const clicks = await tab.evaluate(() => (window as unknown as { clicks: number[] }).clicks);
  // The ✓ waits while the ring fills, and is back once the comments are done.
  await expect.poll(() => badgeOf(background, REDDIT_POST)).toBe("✓");
  // All 8 opened in the end, the one that failed twice; only 2 in the first round.
  expect(clicks).toHaveLength(9);
  expect(clicks[2]! - clicks[0]!).toBeGreaterThan(2000);
});

// Seen in Vivaldi (Dec 20): near the end of a big post Reddit said "Your
// request has been rate limited, please take a break for 98 seconds". Once it
// says so, nothing more is opened, and what loaded is still sent.
test("a Reddit capture stops opening replies once Reddit says it's rate limited", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  test.slow();
  await connect(context, extensionId, background);
  const loaders = Array.from(
    { length: 8 },
    (_, i) =>
      `<faceplate-partial loading="action" src="/svc/shreddit/more-comments/m${i}"><button>${i + 1} more replies</button></faceplate-partial>`,
  ).join("");
  const page = readFileSync(
    new URL("../../../tests/fixtures/reddit/post.html", import.meta.url),
    "utf8",
  ).replace(
    "</shreddit-comment-tree>",
    `${loaders}</shreddit-comment-tree>
    <div id="toaster"></div>
    <script>
      window.clicks = 0;
      for (const b of document.querySelectorAll("faceplate-partial button")) {
        b.addEventListener("click", () => {
          window.clicks += 1;
          b.closest("faceplate-partial").remove();
          // Reddit's message sits in a pop-up component's shadow root.
          const host = document.getElementById("toaster");
          if (!host.shadowRoot) {
            host.attachShadow({ mode: "open" }).innerHTML =
              "<p>Your request has been rate limited, please take a break for 98 seconds and try again.</p>";
          }
        });
      }
    </script>`,
  );
  await context.route("https://www.reddit.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: page }),
  );
  const tab = await context.newPage();
  await tab.goto(REDDIT_POST);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await expect
    .poll(() => shoebox.calls.some((c) => c.path === "/api/extension/reddit"), { timeout: 30_000 })
    .toBe(true);
  // Only the first round (2) was opened; the comments already there were sent.
  expect(await tab.evaluate(() => (window as unknown as { clicks: number }).clicks)).toBe(2);
  const sent = shoebox.calls.find((c) => c.path === "/api/extension/reddit")!.body as {
    capture: { comments: unknown[] };
  };
  expect(sent.capture.comments.length).toBeGreaterThan(0);
});

// Spec 3: a Reddit post's pictures are kept, so a deleted post still shows them.
test("a saved Reddit post's pictures are downloaded here and sent to Shoebox", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  test.slow();
  await connect(context, extensionId, background);
  await context.route("https://www.reddit.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: redditPage }),
  );
  // A tiny 1×1 PNG, served where Reddit keeps the post's picture.
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
    "base64",
  );
  await context.route("https://i.redd.it/**", (route) =>
    route.fulfill({ contentType: "image/png", body: png }),
  );
  const tab = await context.newPage();
  await tab.goto(REDDIT_POST);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/reddit-image"), {
      timeout: 30_000,
    })
    .toMatchObject({ bytes: png.length });
  const sent = shoebox.calls.find((c) => c.path === "/api/extension/reddit-image")!;
  // Sent after the comments, for the same bookmark, with the picture's address and size.
  expect(shoebox.calls.findIndex((c) => c.path === "/api/extension/reddit")).toBeLessThan(
    shoebox.calls.indexOf(sent),
  );
  expect(Object.fromEntries(new URLSearchParams(sent.query))).toMatchObject({
    url: "https://i.redd.it/loaf.jpg",
    w: "1",
    h: "1",
  });
});

// Seen in Vivaldi (Dec 19): the save arrived but the comments never did,
// because the background was stopped before Shoebox answered the save.
test("a Reddit post's comments still arrive when the background is stopped mid-save", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  test.slow();
  await connect(context, extensionId, background);
  await context.route("https://www.reddit.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: redditPage }),
  );
  shoebox.setSaveDelay(3000);
  const tab = await context.newPage();
  await tab.goto(REDDIT_POST);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  // Stop it while Shoebox is still answering the save.
  await expect.poll(() => shoebox.calls.some((c) => c.path === "/api/extension/save")).toBe(true);
  const cdp = await context.newCDPSession(popup);
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.stopAllWorkers");
  await cdp.detach();
  await popup.close();
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/reddit")?.body, {
      timeout: 40_000,
    })
    .toMatchObject({ id: "bm-1", capture: { post: { redditId: "abc123" } } });
});

// A page the reader can't make sense of is reported, not dropped without a word.
test("a Reddit page with no readable post is reported to Shoebox", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  test.slow();
  await connect(context, extensionId, background);
  await context.route("https://www.reddit.com/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<title>Reddit</title><p>Nothing here</p>" }),
  );
  const tab = await context.newPage();
  await tab.goto(REDDIT_POST);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await expect
    .poll(() => shoebox.calls.find((c) => c.path === "/api/extension/reddit")?.body, {
      timeout: 40_000,
    })
    .toMatchObject({ id: "bm-1", problem: "no-post" });
});

test("the popup passes the accessibility scan", async ({ context, background, extensionId }) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/old`);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByText("Already saved")).toBeVisible();
  const results = await new AxeBuilder({ page: popup }).analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
});

// Open library and Move to Trash are kept out of sight in the ⋯ menu (design
// decisions 2026-12-19), with Move to Trash last.
test("Open library and Move to Trash are in the ⋯ menu; Done is the one button", async ({
  context,
  background,
  extensionId,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/page/new`);
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByRole("status")).toHaveText("Saved to library");
  await expect(popup.getByRole("button", { name: "Move to Trash" })).toHaveCount(0);
  await expect(popup.getByRole("button", { name: "Open library" })).toHaveCount(0);
  await popup.getByRole("button", { name: "More" }).click();
  await expect(popup.getByRole("menuitem")).toHaveText(["Open library", "Move to Trash"]);
  // Auto-fill's switch sits between them; the test copy has access to all sites, so it's on.
  const autofill = popup.getByRole("menuitemcheckbox", { name: "Fill in missing details" });
  await expect(autofill).toHaveAttribute("aria-checked", "true");
  await expect(autofill).toHaveAccessibleDescription(/needs details/);
});

test("a page that needs details is read from the tab and sent; other pages never are", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  const saved = await context.newPage();
  await saved.goto(`${ADDRESS}/page/old`);
  const broken = await context.newPage();
  await broken.goto(`${ADDRESS}/page/broken`);
  await expect
    .poll(() => shoebox.calls.filter((c) => c.path === "/api/extension/details").length)
    .toBe(1);
  const sent = shoebox.calls.find((c) => c.path === "/api/extension/details")?.body as {
    url: string;
    html: string;
    contentType: string;
  };
  expect(sent.url).toBe(`${ADDRESS}/page/broken`);
  expect(sent.html).toContain("<title>Page broken</title>");
  expect(sent.contentType).toBe("text/html");
  // Filled in: opening it again sends nothing more.
  await broken.reload();
  await saved.reload();
  await broken.waitForTimeout(500);
  expect(shoebox.calls.filter((c) => c.path === "/api/extension/details")).toHaveLength(1);
});

test("a needs-details link that redirects is matched by where the tab started (#123)", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/s/share`);
  await expect(tab).toHaveURL(`${ADDRESS}/page/post`);
  await expect
    .poll(() => shoebox.calls.filter((c) => c.path === "/api/extension/details").length)
    .toBe(1);
  const sent = shoebox.calls.find((c) => c.path === "/api/extension/details")?.body as {
    url: string;
    startUrl?: string;
  };
  expect(sent.url).toBe(`${ADDRESS}/page/post`);
  expect(sent.startUrl).toBe(`${ADDRESS}/s/share`);
});

test("the popup on a page reached through a saved link's redirect finds that bookmark (#123)", async ({
  context,
  background,
  extensionId,
  shoebox,
}) => {
  await connect(context, extensionId, background);
  const tab = await context.newPage();
  await tab.goto(`${ADDRESS}/s/share`);
  await expect(tab).toHaveURL(`${ADDRESS}/page/post`);
  await expect.poll(() => badgeOf(background, `${ADDRESS}/page/post`)).toBe("✓");
  const popup = await openPopup(context, extensionId, background, tab);
  await expect(popup.getByText("Already saved")).toBeVisible();
  const save = shoebox.calls.find((c) => c.path === "/api/extension/save")?.body as { url: string };
  expect(save.url).toBe(`${ADDRESS}/s/share`);
});
