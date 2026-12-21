import { expect, test, type APIRequestContext } from "@playwright/test";
import { resetTestUser, signInPath } from "./test-user";

/**
 * Reddit capture from the Vivaldi extension, on a real preview with the
 * staging database and staging R2 (spec 3, capture route 1): the extension's
 * sign-in, a saved Reddit post, its comments kept, and a second capture that
 * adds to the first, and the post's picture kept in R2. The extension's own reading of the tab is covered by its
 * browser tests (apps/extension/e2e).
 */

const POST = "https://www.reddit.com/r/Sourdough/comments/abc123/my_first_sourdough_loaf/";
const comment = (id: string, body: string, parent: string | null = null) => ({
  id,
  parent,
  depth: parent ? 1 : 0,
  author: "someone",
  body,
  score: 1,
  postedAt: null,
  edited: false,
});
const capture = (comments: ReturnType<typeof comment>[]) => ({
  post: {
    redditId: "abc123",
    title: "My first sourdough loaf",
    subreddit: "r/Sourdough",
    author: "breadfan",
    body: "Fed the starter for a week.",
    postType: "text",
    score: 10,
    commentCount: comments.length,
    nsfw: false,
    images: [],
  },
  comments,
  links: [{ url: "https://example.com/recipe", commentId: "c1", text: "recipe" }],
});

async function call(request: APIRequestContext, path: string, token: string, body: object) {
  const response = await request.post(path, {
    data: body,
    headers: { authorization: `Bearer ${token}` },
  });
  return { status: response.status(), body: await response.json() };
}

test("the extension's Reddit capture is kept, and a second one adds to it", async ({ page }) => {
  await resetTestUser();
  await page.goto(await signInPath());
  await expect(page.getByRole("heading", { name: "Library" })).toBeVisible();

  // Stands in for the extension's helper on the connect page.
  await page.goto("/extension/connect");
  const session = page.evaluate(
    () =>
      new Promise<{ accessToken: string }>((resolve) => {
        window.addEventListener("message", (event) => {
          if (event.data?.type !== "shoebox:connect") return;
          window.postMessage({ type: "shoebox:connected" }, window.location.origin);
          resolve(event.data.session);
        });
      }),
  );
  await page.getByRole("button", { name: "Connect" }).click();
  const { accessToken } = await session;
  expect(accessToken).toBeTruthy();

  const saved = await call(page.request, "/api/extension/save", accessToken, {
    url: POST,
    title: "My first sourdough loaf : r/Sourdough",
    clientSaveId: crypto.randomUUID(),
  });
  expect(saved.status).toBe(200);
  const id = saved.body.id as string;

  await test.step("a capture for another post is refused", async () => {
    const wrong = await call(page.request, "/api/extension/reddit", accessToken, {
      id,
      capture: { ...capture([]), post: { ...capture([]).post, redditId: "zzz999" } },
    });
    expect(wrong.status).toBe(400);
  });

  await test.step("the first capture keeps the comments and the link", async () => {
    const first = await call(page.request, "/api/extension/reddit", accessToken, {
      id,
      capture: capture([comment("c1", "Great crumb!"), comment("c2", "Thanks", "c1")]),
    });
    expect(first).toEqual({ status: 200, body: { ok: true, commentsSaved: 2, linksAdded: 1 } });
  });

  await test.step("a second capture adds new comments and keeps the old ones", async () => {
    const second = await call(page.request, "/api/extension/reddit", accessToken, {
      id,
      capture: capture([comment("c1", "[removed]"), comment("c3", "Late reply")]),
    });
    expect(second).toEqual({ status: 200, body: { ok: true, commentsSaved: 3, linksAdded: 0 } });
  });

  await test.step("the post's picture is kept once in R2, and a non-picture is refused", async () => {
    const send = async (bytes: Buffer, url = "https://i.redd.it/loaf.png") => {
      const query = new URLSearchParams({ id, url, w: "1", h: "1" });
      const response = await page.request.post(`/api/extension/reddit-image?${query}`, {
        data: bytes,
        headers: { authorization: `Bearer ${accessToken}`, "content-type": "image/png" },
      });
      return { status: response.status(), body: await response.json() };
    };
    // A 1×1 PNG.
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );
    expect(await send(png)).toEqual({
      status: 200,
      body: { ok: true, position: 1, already: false },
    });
    expect((await send(png, "https://i.redd.it/loaf.png?s=other")).body).toMatchObject({
      already: true,
    });
    expect(
      (await send(Buffer.from("<svg onload=alert(1)>"), "https://i.redd.it/x.png")).status,
    ).toBe(415);
  });
});
