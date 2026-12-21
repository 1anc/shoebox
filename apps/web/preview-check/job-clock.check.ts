import { expect, test } from "./diagnostics";
import { admin, onVercel, resetTestUser } from "./test-user";

/**
 * The job clock on a real preview (Issue #61): Supabase Cron in the staging
 * database finds a due retry and calls this preview's worker, which fetches
 * the details. Nothing in the app is opened, so only the clock can do it.
 * Runs only when a Vercel preview is given; start it with only: "job clock"
 * for a change to the job clock or the worker.
 */

const CLOCK_WAIT = 150_000;
const LINK = "https://en.wikipedia.org/wiki/Sourdough";

test("the job clock runs a due retry on its own", async ({ request, baseURL }) => {
  test.skip(!onVercel(), "Supabase can only call a public address: give a Vercel preview");
  test.setTimeout(CLOCK_WAIT + 30_000);
  const ownerId = await resetTestUser();
  const db = admin();

  await test.step("the worker refuses calls without the secret", async () => {
    const response = await request.post("/api/jobs/run", {
      headers: { authorization: "Bearer not-the-secret-not-the-secret-not-the" },
    });
    expect(response.status()).toBe(401);
  });

  await test.step("point staging's clock at this preview", async () => {
    // Staging has no fixed app address, so each check points it at its preview.
    const { error } = await db.rpc("set_job_worker", {
      url: `${baseURL}/api/jobs/run`,
      bypass: process.env.VERCEL_BYPASS_SECRET ?? "",
    });
    expect(error?.message ?? null).toBeNull();
  });

  const bookmarkId = await test.step("a bookmark with a retry that is due now", async () => {
    // Written straight into staging, so no save starts the worker.
    const bookmark = await db
      .from("bookmarks")
      .insert({ owner_id: ownerId, url: LINK, saved_via: "web", processing_state: "pending" })
      .select("id")
      .single();
    expect(bookmark.error?.message ?? null).toBeNull();
    const job = await db.from("jobs").insert({
      owner_id: ownerId,
      type: "fetch_details",
      bookmark_id: bookmark.data!.id,
      attempts: 1,
      last_error: "The site answered 503 (made up by the preview check)",
      run_after: new Date().toISOString(),
    });
    expect(job.error?.message ?? null).toBeNull();
    return bookmark.data!.id;
  });

  await test.step("within about a minute the clock runs it", async () => {
    const started = Date.now();
    await expect
      .poll(
        async () => {
          const { data } = await db
            .from("bookmarks")
            .select("title, processing_state")
            .eq("id", bookmarkId)
            .single();
          return data;
        },
        { timeout: CLOCK_WAIT, intervals: [5_000] },
      )
      .toMatchObject({ processing_state: "done", title: expect.stringMatching(/Sourdough/) });
    const seconds = Math.round((Date.now() - started) / 1000);
    test.info().annotations.push({ type: "job clock", description: `ran after ${seconds} s` });
    console.log(`Job clock: the retry ran after ${seconds} s`);
    const { data: job } = await db
      .from("jobs")
      .select("status, attempts")
      .eq("bookmark_id", bookmarkId)
      // A web page also queues a Reader job (read_page), so pick the retried one.
      .eq("type", "fetch_details")
      .single();
    expect(job).toMatchObject({ status: "done", attempts: 2 });
  });
});
