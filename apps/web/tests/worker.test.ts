import { describe, expect, it } from "vitest";
import type { AdminClient } from "@shoebox/db/as-owner";
import { runDueJobs } from "../lib/jobs/worker";

/** A stand-in database with one due fetch_details job, recording every change. */
function fakeDatabase(bookmarkUrl: string, attempts = 1, type = "fetch_details") {
  const changes: { table: string; patch: unknown; filters: unknown[][] }[] = [];
  let claimed = false;
  const job = {
    id: "job-1",
    owner_id: "owner-a",
    type,
    bookmark_id: "bm-1",
    attempts,
  };
  const admin = {
    rpc: async () => {
      const data = claimed ? [] : [job];
      claimed = true;
      return { data, error: null };
    },
    from: (table: string) => {
      const filters: unknown[][] = [];
      let patch: unknown;
      const chain = {
        select: () => chain,
        update: (p: unknown) => {
          patch = p;
          changes.push({ table, patch, filters });
          return chain;
        },
        eq: (...f: unknown[]) => {
          filters.push(f);
          return chain;
        },
        neq: (...f: unknown[]) => {
          filters.push(["not", ...f]);
          return chain;
        },
        maybeSingle: async () => ({
          data: { id: "bm-1", url: bookmarkUrl, title: "", description: "", type: "other" },
          error: null,
        }),
        then: (resolve: (v: unknown) => void) => resolve({ error: null }),
      };
      return chain;
    },
  };
  return { admin: admin as unknown as AdminClient, changes };
}

describe("the job worker", () => {
  it("schedules a retry when fetching fails, only touching the owner's rows", async () => {
    // The fetcher refuses local addresses, so this fails without any network.
    const { admin, changes } = fakeDatabase("http://127.0.0.1/secret");
    expect(await runDueJobs(admin)).toBe(1);
    const jobChange = changes.find((c) => c.table === "jobs");
    expect(jobChange?.patch).toMatchObject({
      status: "queued",
      last_error: expect.stringMatching(/private network/),
    });
    expect(jobChange?.filters).toContainEqual(["owner_id", "owner-a"]);
    expect(changes.some((c) => c.table === "bookmarks")).toBe(false);
  });

  it('marks the bookmark "needs details" after the quick retries (DET-1)', async () => {
    const { admin, changes } = fakeDatabase("http://127.0.0.1/secret", 4);
    await runDueJobs(admin);
    const change = changes.find((c) => c.table === "bookmarks");
    expect(change?.patch).toEqual({ processing_state: "needs_details" });
    // Never over details another path filled meanwhile (Issue #142).
    expect(change?.filters).toContainEqual(["not", "processing_state", "done"]);
  });

  it("hands back a job type this version doesn't know, without using up a try", async () => {
    // Previews share staging, so an older preview's worker can claim a job
    // type added by a newer branch. It must not crash or fail that job.
    const { admin, changes } = fakeDatabase("https://example.com", 1, "made_up_job");
    expect(await runDueJobs(admin)).toBe(1);
    expect(changes.find((c) => c.table === "jobs")?.patch).toMatchObject({
      status: "queued",
      attempts: 0,
      last_error: expect.stringMatching(/doesn't know/),
    });
  });

  it("does nothing on a copy without the admin key", async () => {
    expect(await runDueJobs(null)).toBe(0);
  });
});
