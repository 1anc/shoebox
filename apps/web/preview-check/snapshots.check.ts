import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { createStore, storageKey } from "@shoebox/core/storage";
import { resetTestUser, signInPath } from "./test-user";

/**
 * The Saved copy tab on a real preview (spec 6.1, 8.3): a copy stored in the
 * staging R2 bucket opens through the app's short-lived link, inside a frame
 * where its scripts can't run. Making copies of real pages is checked by the
 * Snapshots workflow against staging (jobs/snapshots).
 */

const STAGING_URL = "https://syoxeiavgbusdtgttuqy.supabase.co";
const BOOKMARK = "00000000-0000-4000-8000-00000000c0b1";

// A copy whose script would change the heading if it ever ran.
const COPY = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Check copy</title></head><body>
<h1 id="t">Saved copy check</h1>
<script>document.getElementById("t").textContent = "a script ran";</script>
</body></html>`;

test("a saved copy opens on the preview", async ({ page, browser }) => {
  const env = process.env;
  test.skip(
    !env.R2_ACCOUNT_ID || !env.R2_FILES_ACCESS_KEY_ID || !env.R2_FILES_SECRET_ACCESS_KEY,
    "The R2 file secrets aren't set up yet (docs/snapshots.md)",
  );
  const owner = await resetTestUser();

  await test.step("put a copy in staging", async () => {
    const db = createClient(STAGING_URL, env.STAGING_SECRET_KEY ?? "", {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const bookmark = await db.from("bookmarks").insert({
      id: BOOKMARK,
      owner_id: owner,
      url: "https://example.com/saved-copy-check",
      normalized_url: "example.com/saved-copy-check",
      title: "Saved copy check",
      site_name: "example.com",
      type: "article",
      saved_via: "web",
      processing_state: "done",
    });
    if (bookmark.error) throw new Error(`Couldn't add the bookmark: ${bookmark.error.message}`);
    const store = createStore({
      endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      bucket: "shoebox-files-staging",
      accessKeyId: env.R2_FILES_ACCESS_KEY_ID ?? "",
      secretAccessKey: env.R2_FILES_SECRET_ACCESS_KEY ?? "",
    });
    const key = storageKey(owner, "snapshots", BOOKMARK, "preview-check.html");
    await store.put(key, gzipSync(COPY), "text/html; charset=utf-8", { contentEncoding: "gzip" });
    const snapshot = await db.from("snapshots").insert({
      owner_id: owner,
      bookmark_id: BOOKMARK,
      status: "done",
      storage_key: key,
      captured_at: new Date().toISOString(),
    });
    if (snapshot.error) throw new Error(`Couldn't add the snapshot: ${snapshot.error.message}`);
  });

  await test.step("the Saved copy tab shows it, with no script run", async () => {
    await page.goto(await signInPath());
    await page.getByRole("button", { name: /Saved copy check/ }).click();
    const panel = page.getByRole("region", { name: "Bookmark" });
    await panel.getByRole("tab", { name: "Saved copy" }).click();
    await expect(panel.getByText(/^Saved \d+ \w+ \d{4}$/)).toBeVisible();
    const frame = panel.frameLocator('iframe[title^="Saved copy"]');
    await expect(frame.locator("h1")).toHaveText("Saved copy check", { timeout: 20_000 });
    await page.screenshot({ path: join(import.meta.dirname, "results/screens", "saved-copy.png") });
  });

  await test.step("signed out, the copy's link is refused", async () => {
    const stranger = await browser.newContext({
      extraHTTPHeaders: test.info().project.use.extraHTTPHeaders,
    });
    // Follow redirects (Vercel's bypass cookie, then the sign-in guard in
    // proxy.ts): a signed-out visitor must end on the sign-in screen or a
    // 401, on the preview itself, never on the file in R2.
    const response = await stranger.request.get(`/copy/${BOOKMARK}`);
    const landed = new URL(response.url());
    expect(landed.host).toBe(new URL(process.env.PREVIEW_URL ?? "").host);
    if (response.status() !== 401) expect(landed.pathname).toBe("/sign-in");
    await stranger.close();
  });
});
