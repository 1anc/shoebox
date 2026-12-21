import { expect, test } from "@playwright/test";
import { normalizeLink } from "@shoebox/core/url";
import { admin, resetTestUser, signInPath } from "./test-user";

/**
 * Auto-fill from Vivaldi on a real preview (spec 2.2, DET-1): the links list
 * says which bookmarks need details, a page sent for one of them fills in
 * its details, and a page that doesn't need them is refused.
 */

const LINK = "https://example.com/autofill-check";
const PAGE = `<!doctype html><html><head><title>Autofill check page</title>
<meta name="description" content="Read from the open tab."></head><body><p>Hello</p></body></html>`;

test("a needs-details page sent by the extension fills in its details", async ({ page }) => {
  const ownerId = await resetTestUser();
  const { data, error } = await admin()
    .from("bookmarks")
    .insert({
      owner_id: ownerId,
      url: LINK,
      normalized_url: normalizeLink(LINK),
      site_name: "example.com",
      saved_via: "web",
      processing_state: "needs_details",
    })
    .select("id")
    .single();
  expect(error?.message ?? null).toBeNull();

  await page.goto(await signInPath());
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
  const headers = { authorization: `Bearer ${(await session).accessToken}` };

  const links = await (await page.request.get("/api/extension/links", { headers })).json();
  expect(links.needsDetails).toContain(normalizeLink(LINK));

  const refused = await page.request.post("/api/extension/details", {
    headers,
    data: { url: "https://example.com/not-saved", html: PAGE, contentType: "text/html" },
  });
  expect(refused.status()).toBe(404);

  const sent = await page.request.post("/api/extension/details", {
    headers,
    data: { url: `${LINK}?utm_source=tab`, html: PAGE, contentType: "text/html" },
  });
  expect(sent.status()).toBe(200);

  // A link that redirected (a Reddit share link, #123): saved under where the tab started.
  const START = "https://example.com/autofill-start";
  const { data: started } = await admin()
    .from("bookmarks")
    .insert({
      owner_id: ownerId,
      url: START,
      normalized_url: normalizeLink(START),
      site_name: "example.com",
      saved_via: "web",
      processing_state: "needs_details",
    })
    .select("id")
    .single();
  const redirected = await page.request.post("/api/extension/details", {
    headers,
    data: {
      url: "https://example.com/autofill-landed",
      startUrl: START,
      html: PAGE,
      contentType: "text/html",
    },
  });
  expect(redirected.status()).toBe(200);
  expect((await redirected.json()).id).toBe(started!.id);

  const { data: filled } = await admin()
    .from("bookmarks")
    .select("title, description, processing_state")
    .eq("id", data!.id)
    .single();
  expect(filled).toEqual({
    title: "Autofill check page",
    description: "Read from the open tab.",
    processing_state: "done",
  });
});
