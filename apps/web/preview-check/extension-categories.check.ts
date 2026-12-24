import { expect, test, type APIRequestContext } from "./diagnostics";
import { resetTestUser, signInPath } from "./test-user";

/**
 * The Vivaldi popup's categories, on a real preview with the staging
 * database (spec 2.2): the list, "+ Create", ticked categories added to a
 * save, sent with a save that waited, and an already-saved page's categories
 * coming back so they start ticked. The popup itself is covered by the
 * extension's browser tests (apps/extension/e2e).
 */

async function call(
  request: APIRequestContext,
  path: string,
  token: string,
  body?: object,
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers = { authorization: `Bearer ${token}` };
  const response = body
    ? await request.post(path, { data: body, headers })
    : await request.get(path, { headers });
  return { status: response.status(), body: await response.json() };
}

test("the extension's categories: list, create, add to a save, ticked when saved again", async ({
  page,
}) => {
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

  const made = await call(page.request, "/api/extension/categories", accessToken, {
    name: "Popup check",
    parentId: null,
  });
  expect(made.status).toBe(200);
  const categoryId = made.body.id as string;

  const list = await call(page.request, "/api/extension/categories", accessToken);
  expect(list.status).toBe(200);
  expect(list.body.categories).toEqual(
    expect.arrayContaining([expect.objectContaining({ id: categoryId, name: "Popup check" })]),
  );

  const url = `https://example.com/popup-categories-${Date.now()}`;
  const saved = await call(page.request, "/api/extension/save", accessToken, {
    url,
    title: "Popup categories",
    clientSaveId: crypto.randomUUID(),
  });
  expect(saved.status).toBe(200);
  const added = await call(page.request, "/api/extension/bookmark-categories", accessToken, {
    id: saved.body.id,
    categoryIds: [categoryId],
  });
  expect(added.status).toBe(200);

  await test.step("the site is remembered, and guessed for its next page (Issue #137)", async () => {
    const copy = await call(page.request, "/api/extension/categories", accessToken);
    expect(copy.body.habits).toEqual({
      sites: { "example.com": { [categoryId]: 2.5 } },
      names: { [categoryId]: [["check", "popup"]] },
    });
    const next = await call(page.request, "/api/extension/save", accessToken, {
      // The front page, which can be read: a page that can't be is tried again for a while.
      url: `https://example.com/?next=${Date.now()}`,
      title: "Another page",
      clientSaveId: crypto.randomUUID(),
    });
    // Both apps ask the same way, right after the save and until the page has been read.
    for (const app of ["extension", "phone"]) {
      const path = `/api/${app}/category-guesses/${next.body.id}`;
      const guesses = await call(page.request, path, accessToken);
      expect(guesses.status).toBe(200);
      expect(guesses.body.categories).toEqual([categoryId]);
    }
    const path = `/api/extension/category-guesses/${next.body.id}`;
    await expect
      .poll(async () => (await call(page.request, path, accessToken)).body.settled)
      .toBe(true);
    const nobody = `/api/phone/category-guesses/${crypto.randomUUID()}`;
    expect((await call(page.request, nobody, accessToken)).body.categories).toEqual([]);
  });

  await test.step("saved again: its categories come back, to start ticked", async () => {
    const again = await call(page.request, "/api/extension/save", accessToken, {
      url,
      title: "Popup categories",
      clientSaveId: crypto.randomUUID(),
    });
    expect(again.body).toMatchObject({ already: true, categoryIds: [categoryId] });
  });

  await test.step("a save that waited brings its categories", async () => {
    const waited = await call(page.request, "/api/extension/save", accessToken, {
      url: `${url}-waited`,
      title: "Waited",
      clientSaveId: crypto.randomUUID(),
      categoryIds: [categoryId],
    });
    const again = await call(page.request, "/api/extension/save", accessToken, {
      url: `${url}-waited`,
      title: "Waited",
      clientSaveId: crypto.randomUUID(),
    });
    expect(waited.status).toBe(200);
    expect(again.body.categoryIds).toEqual([categoryId]);
  });

  await test.step("the bookmark shows the category in the library", async () => {
    await page.goto(`/c/${categoryId}`);
    await expect(page.getByText("Popup categories").first()).toBeVisible();
  });
});
