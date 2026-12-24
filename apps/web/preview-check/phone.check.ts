import { join } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "./diagnostics";
import { normalizeLink } from "@shoebox/core/url";
import { admin, resetTestUser, signInPath } from "./test-user";

/**
 * The Android app's calls on a real preview (Issues #17 and #18, spec 2.1
 * and 10): connect from the web page, save as the phone does, a save sent
 * twice kept once, Undo, staying signed in, and the web view's own sign-in.
 * The phone itself is tried by the owner with the test APK.
 */

const shot = (page: Page, name: string) =>
  page.screenshot({
    path: join(import.meta.dirname, "results/screens", `${name}.png`),
    fullPage: true,
  });

type Session = { accessToken: string; refreshToken: string; webTokenHash: string; email: string };

async function call(request: APIRequestContext, path: string, body: object, token?: string) {
  const response = await request.post(path, {
    data: body,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: response.status(), body: await response.json() };
}

const rows = (page: Page) => page.getByRole("list", { name: "Bookmarks" }).getByRole("listitem");

test("the phone app connects, saves, undoes and stays signed in", async ({ page, browser }) => {
  const ownerId = await resetTestUser();
  let session: Session | undefined;

  await test.step("the connect page hands out a one-time link for the test app", async () => {
    await page.goto(await signInPath());
    await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();
    await page.goto("/phone/connect");
    await expect(page.getByRole("heading", { name: "Connect the phone app" })).toBeVisible();
    await shot(page, "phone-1-connect-page");
    const launched: string[] = [];
    page.on("console", (message) => launched.push(message.text()));
    await page.getByRole("button", { name: "Connect" }).click();
    const open = page.getByRole("link", { name: "Open the Shoebox app" });
    // Next.js has its own hidden alert (the route announcer), so look for the page's own error text.
    const failed = page.getByRole("alert").filter({ hasText: /\w/ });
    await expect(open.or(failed)).toBeVisible({ timeout: 20_000 });
    await shot(page, "phone-1b-after-connect");
    console.log("Connect page after tapping Connect:", page.url(), launched.join(" | "));
    await expect(open).toBeVisible();
    const link = new URL((await open.getAttribute("href")) ?? "");
    // A preview opens only the test app, never the live one.
    expect(link.protocol).toBe("shoebox-test:");
    expect(link.host).toBe("connect");
    expect(new URL(link.searchParams.get("site") ?? "").origin).toBe(new URL(page.url()).origin);
    const token = link.searchParams.get("token") ?? "";

    const swapped = await call(page.request, "/api/phone/session", { token });
    expect(swapped.status).toBe(200);
    session = swapped.body as Session;
    expect(session.accessToken).toBeTruthy();
    expect(session.webTokenHash).toBeTruthy();

    // The link works once.
    expect((await call(page.request, "/api/phone/session", { token })).status).toBe(401);
  });

  const s = () => session!;
  const id = crypto.randomUUID();

  await test.step("a share saves, and the same save sent twice is kept once (SAVE-10)", async () => {
    const share = {
      clientSaveId: id,
      text: "Bread https://en.wikipedia.org/wiki/Bread?utm_source=share",
      subject: "Bread",
    };
    const first = await call(page.request, "/api/phone/save", share, s().accessToken);
    expect(first.status).toBe(200);
    expect(first.body.already).toBe(false);
    const again = await call(page.request, "/api/phone/save", share, s().accessToken);
    expect(again.body).toMatchObject({ ok: true, already: true, id: first.body.id });
  });

  await test.step("text with no link is saved as a note (NOTE-1)", async () => {
    const note = await call(
      page.request,
      "/api/phone/save",
      { clientSaveId: crypto.randomUUID(), text: "Phone check note\nSecond line", subject: "" },
      s().accessToken,
    );
    expect(note.status).toBe(200);
  });

  await test.step("Undo takes back only the save it made (SAVE-7)", async () => {
    const other = crypto.randomUUID();
    await call(
      page.request,
      "/api/phone/save",
      { clientSaveId: other, text: "https://example.com/undo-me", subject: "" },
      s().accessToken,
    );
    const undone = await call(
      page.request,
      "/api/phone/undo",
      { clientSaveId: other },
      s().accessToken,
    );
    expect(undone.body).toMatchObject({ ok: true, undone: 1 });
    const again = await call(
      page.request,
      "/api/phone/undo",
      { clientSaveId: other },
      s().accessToken,
    );
    expect(again.body).toMatchObject({ ok: true, undone: 0 });
  });

  await test.step("the save sheet adds a category and a note to the save (SAVE-5, SAVE-9)", async () => {
    const list = await page.request.get("/api/phone/categories", {
      headers: { authorization: `Bearer ${s().accessToken}` },
    });
    expect(list.status()).toBe(200);
    expect(Array.isArray((await list.json()).categories)).toBe(true);
    const made = await call(
      page.request,
      "/api/phone/categories",
      { name: "Phone check category" },
      s().accessToken,
    );
    expect(made.status).toBe(200);
    const picks = { clientSaveId: id, categoryIds: [made.body.id], note: "From the sheet" };
    expect((await call(page.request, "/api/phone/sheet", picks, s().accessToken)).status).toBe(200);
    // Sent twice (a retry), it changes nothing.
    expect((await call(page.request, "/api/phone/sheet", picks, s().accessToken)).status).toBe(200);
  });

  await test.step("sharing a saved link again: Already saved, sheet picks, Undo (SAVE-4, SAVE-8)", async () => {
    const auth = { authorization: `Bearer ${s().accessToken}` };
    const list = await page.request.get("/api/phone/links", { headers: auth });
    expect(list.status()).toBe(200);
    const { version, links } = await list.json();
    const bread = links.find((l: { key: string }) => l.key === "en.wikipedia.org/wiki/Bread");
    expect(bread).toMatchObject({ saves: 1, note: expect.stringContaining("From the sheet") });
    expect(bread.categories).toHaveLength(1);
    // Nothing changed: only the version comes back.
    const same = await page.request.get(`/api/phone/links?have=${version}`, { headers: auth });
    expect(await same.json()).toEqual({ ok: true, version, same: true });

    const again = crypto.randomUUID();
    const share = { clientSaveId: again, text: "https://en.wikipedia.org/wiki/Bread", subject: "" };
    const saved = await call(page.request, "/api/phone/save", share, s().accessToken);
    expect(saved.body).toMatchObject({ already: true, id: bread.id });
    const picks = {
      clientSaveId: again,
      categoryIds: [],
      note: "Second look",
      savedOn: "18 Dec 2026",
    };
    const sheet = await call(page.request, "/api/phone/sheet", picks, s().accessToken);
    expect(sheet.body).toMatchObject({ ok: true, id: bread.id });
    const after = (
      await (await page.request.get("/api/phone/links", { headers: auth })).json()
    ).links.find((l: { id: string }) => l.id === bread.id);
    expect(after.saves).toBe(2);
    expect(after.note).toMatch(/From the sheet[\s\S]*\n\nSaved again on 18 Dec 2026\nSecond look$/);

    // Undo takes this save out of the Save history; the bookmark stays.
    const undone = await call(
      page.request,
      "/api/phone/undo",
      { clientSaveId: again },
      s().accessToken,
    );
    expect(undone.body).toMatchObject({ ok: true, undone: 1 });
    const back = (
      await (await page.request.get("/api/phone/links", { headers: auth })).json()
    ).links.find((l: { id: string }) => l.id === bread.id);
    expect(back.saves).toBe(1);
  });

  await test.step("calls without the app's sign-in are refused", async () => {
    const refused = await call(page.request, "/api/phone/save", { clientSaveId: "x", text: "a" });
    expect(refused.status).toBe(401);
  });

  await test.step("the app stays signed in, and can sign its web view in again", async () => {
    const fresh = await call(page.request, "/api/phone/refresh", {
      refreshToken: s().refreshToken,
    });
    expect(fresh.status).toBe(200);
    const web = await call(page.request, "/api/phone/web-sign-in", {}, fresh.body.accessToken);
    expect(web.status).toBe(200);

    // A fresh browser, like the app's web view: signed in by the token alone.
    const bypass = process.env.VERCEL_BYPASS_SECRET ?? "";
    const context = await browser.newContext({
      baseURL: process.env.PREVIEW_URL,
      hasTouch: true,
      extraHTTPHeaders: bypass
        ? { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" }
        : {},
    });
    const phone = await context.newPage();
    await phone.goto(`/auth/confirm?type=email&token_hash=${web.body.webTokenHash}`);
    await expect(phone.getByRole("heading", { name: "Library" })).toBeVisible();
    await expect(rows(phone)).toHaveCount(2);
    await expect(rows(phone).filter({ hasText: "Phone check note" })).toHaveCount(1);
    await expect(rows(phone).filter({ hasText: /Bread/ })).toHaveCount(1);
    await expect(rows(phone).filter({ hasText: /Bread/ })).toContainText("Phone check category");
    await shot(phone, "phone-2-library-after-saves");

    // A share uploaded while the library is open shows without a restart:
    // the app tells the page, and the page reloads its list.
    const share = async (n: number) => {
      const saved = await call(
        page.request,
        "/api/phone/save",
        { clientSaveId: crypto.randomUUID(), text: `Phone check note ${n}`, subject: "" },
        s().accessToken,
      );
      expect(saved.status).toBe(200);
    };
    await share(3);
    await phone.evaluate(() => window.dispatchEvent(new Event("shoebox:refresh")));
    await expect(rows(phone)).toHaveCount(3);

    // Pull to refresh: a finger pulls down from the top of the list and lets go.
    await share(4);
    await phone.evaluate(async () => {
      const touch = (y: number) =>
        new Touch({ identifier: 1, target: document.body, clientX: 150, clientY: y });
      const send = (type: string, y: number, down: boolean) =>
        document.body.dispatchEvent(
          new TouchEvent(type, {
            touches: down ? [touch(y)] : [],
            changedTouches: [touch(y)],
            bubbles: true,
            cancelable: true,
          }),
        );
      window.scrollTo(0, 0);
      send("touchstart", 120, true);
      for (let y = 140; y <= 320; y += 30) {
        send("touchmove", y, true);
        await new Promise((r) => setTimeout(r, 16));
      }
      await new Promise((r) => setTimeout(r, 50));
      send("touchend", 320, false);
    });
    await expect(rows(phone)).toHaveCount(4);
    await shot(phone, "phone-3-after-pull-to-refresh");
    await context.close();
  });

  await test.step("a Reddit post's comments read on the phone are kept (spec 3, route 2)", async () => {
    const post = "https://old.reddit.com/r/Sourdough/comments/abc123/my_first_sourdough_loaf/";
    const saved = await call(
      page.request,
      "/api/phone/save",
      { clientSaveId: crypto.randomUUID(), text: post, subject: "My first sourdough loaf" },
      s().accessToken,
    );
    expect(saved.status).toBe(200);
    // The phone opens the post by its id next.
    expect(saved.body.redditUrl).toBe("https://www.reddit.com/comments/abc123/");
    const capture = {
      post: {
        redditId: "abc123",
        title: "My first sourdough loaf",
        subreddit: "r/Sourdough",
        author: "breadfan",
        body: "Fed the starter for a week.",
        postType: "text",
        score: 10,
        commentCount: 2,
        nsfw: false,
        images: [],
      },
      comments: [
        {
          id: "p1",
          parent: null,
          depth: 0,
          author: "a",
          body: "Nice",
          score: 1,
          postedAt: null,
          edited: false,
        },
        {
          id: "p2",
          parent: "p1",
          depth: 1,
          author: "b",
          body: "Agreed",
          score: 1,
          postedAt: null,
          edited: false,
        },
      ],
      links: [],
    };
    const kept = await call(
      page.request,
      "/api/phone/reddit",
      { id: saved.body.id, capture },
      s().accessToken,
    );
    expect(kept).toEqual({ status: 200, body: { ok: true, commentsSaved: 2, linksAdded: 0 } });
    // A page the phone couldn't read is reported, not lost.
    const problem = await call(
      page.request,
      "/api/phone/reddit",
      { id: saved.body.id, problem: "no-post" },
      s().accessToken,
    );
    expect(problem.status).toBe(200);
    // An ordinary link isn't read as Reddit.
    const plain = await call(
      page.request,
      "/api/phone/save",
      { clientSaveId: crypto.randomUUID(), text: "https://example.com/not-reddit", subject: "" },
      s().accessToken,
    );
    expect(plain.body.redditUrl).toBeUndefined();

    // A share link Reddit wouldn't show the server takes its title, subreddit
    // and post key from the post the phone read (Issue #142). The id can't be
    // a real post's, and nothing here asks Reddit.
    const share = "https://www.reddit.com/r/Sourdough/s/PhoneCheck142";
    const made = await admin()
      .from("bookmarks")
      .insert({
        owner_id: ownerId,
        url: share,
        normalized_url: normalizeLink(share),
        site_name: "reddit.com",
        saved_via: "android",
        type: "reddit",
        processing_state: "needs_details",
      })
      .select("id")
      .single();
    expect(made.error?.message ?? null).toBeNull();
    const filled = await call(
      page.request,
      "/api/phone/reddit",
      {
        id: made.data!.id,
        capture: {
          ...capture,
          post: { ...capture.post, redditId: "zzzzzzzzz142", title: "My shared loaf" },
        },
      },
      s().accessToken,
    );
    expect(filled.status).toBe(200);
    const after = await admin()
      .from("bookmarks")
      .select("title, site_name, normalized_url, processing_state")
      .eq("id", made.data!.id)
      .single();
    expect(after.data).toEqual({
      title: "My shared loaf",
      site_name: "r/Sourdough",
      normalized_url: "reddit.com/comments/zzzzzzzzz142",
      processing_state: "done",
    });
  });
});
