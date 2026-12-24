import { describe, expect, it } from "vitest";
import { fetchDetailsJob } from "../src/enrich/fetch-details-job";
import { fillFromCapturedPost } from "../src/enrich/reddit-post-details";

const SHARE = "https://www.reddit.com/r/Bitwarden/s/AbCdEf123";
const POST = "https://www.reddit.com/r/Sourdough/comments/1abc23/my_first_loaf/";
type Db = Parameters<typeof fillFromCapturedPost>[0];

/**
 * A stand-in for the owner-scoped helper with two tables. It records each
 * change with its filters, and applies the "not done yet" filter like the
 * database would.
 */
function fakeDb(bookmark: Record<string, unknown>, post: Record<string, unknown> | null) {
  const changes: { patch: Record<string, unknown>; applied: boolean }[] = [];
  const row: Record<string, unknown> = {
    id: "bm-1",
    title: "",
    description: "",
    type: "reddit",
    ...bookmark,
  };
  const db = {
    select: (table: string) => {
      const chain = {
        eq: () => chain,
        maybeSingle: async () => ({
          data: table === "reddit_posts" ? post : { ...row },
          error: null,
        }),
      };
      return chain;
    },
    update: (_table: string, patch: Record<string, unknown>) => {
      let notDone = false;
      const chain = {
        eq: () => chain,
        neq: (column: string, value: string) => {
          if (column === "processing_state" && value === "done") notDone = true;
          return chain;
        },
        then: (resolve: (v: unknown) => void) => {
          const applied = !(notDone && row.processing_state === "done");
          changes.push({ patch, applied });
          if (applied) Object.assign(row, patch);
          resolve({ error: null });
        },
      };
      return chain;
    },
    insert: async () => ({ error: null }),
  };
  return { db: db as unknown as Db, changes, row };
}

const captured = {
  reddit_id: "1xYz9q",
  title: "How do I export my vault?",
  subreddit: "r/Bitwarden",
};
const blocked = () => Promise.reject(new Error("403"));

describe("a Reddit bookmark takes its details from the captured post (Issue #142)", () => {
  it("fills a share link the server couldn't open: title, subreddit, post key, done", async () => {
    const { db, row } = fakeDb({ url: SHARE, processing_state: "needs_details" }, captured);
    expect(await fillFromCapturedPost(db, "bm-1")).toBe(true);
    expect(row).toMatchObject({
      title: "How do I export my vault?",
      site_name: "r/Bitwarden",
      normalized_url: "reddit.com/comments/1xyz9q",
      processing_state: "done",
    });
  });

  it("works when the capture arrives before the server has tried (still pending)", async () => {
    const { db, row } = fakeDb({ url: SHARE, processing_state: "pending" }, captured);
    expect(await fillFromCapturedPost(db, "bm-1")).toBe(true);
    // The server's own try comes later, is refused, and must not undo it.
    await fetchDetailsJob(db, "bm-1", blocked);
    expect(row).toMatchObject({ title: "How do I export my vault?", processing_state: "done" });
  });

  it("works when the server tries first: its job uses a capture that is already there", async () => {
    const { db, row } = fakeDb({ url: SHARE, processing_state: "pending" }, captured);
    await fetchDetailsJob(db, "bm-1", blocked);
    expect(row).toMatchObject({ title: "How do I export my vault?", processing_state: "done" });
  });

  it("replaces a title made from the address, but keeps one the owner typed", async () => {
    const made = fakeDb(
      { url: POST, title: "My first loaf", processing_state: "needs_details" },
      captured,
    );
    await fillFromCapturedPost(made.db, "bm-1");
    expect(made.row.title).toBe("How do I export my vault?");
    const typed = fakeDb(
      { url: POST, title: "Bread notes", processing_state: "needs_details" },
      captured,
    );
    await fillFromCapturedPost(typed.db, "bm-1");
    expect(typed.row.title).toBe("Bread notes");
  });

  it("leaves a post link's key alone", async () => {
    const { db, changes } = fakeDb({ url: POST, processing_state: "needs_details" }, captured);
    await fillFromCapturedPost(db, "bm-1");
    expect(changes.some((c) => "normalized_url" in c.patch)).toBe(false);
  });

  it("does nothing when done already, with no capture, or with Reddit's general title", async () => {
    const done = fakeDb({ url: SHARE, processing_state: "done", title: "Kept" }, captured);
    expect(await fillFromCapturedPost(done.db, "bm-1")).toBe(false);
    const none = fakeDb({ url: SHARE, processing_state: "needs_details" }, null);
    expect(await fillFromCapturedPost(none.db, "bm-1")).toBe(false);
    const general = fakeDb(
      { url: SHARE, processing_state: "needs_details" },
      { ...captured, title: "Reddit - The heart of the internet" },
    );
    expect(await fillFromCapturedPost(general.db, "bm-1")).toBe(false);
    expect(general.changes).toEqual([]);
  });

  it("isn't used for a link that isn't Reddit", async () => {
    const { db } = fakeDb(
      { url: "https://example.com/a", processing_state: "needs_details" },
      captured,
    );
    expect(await fillFromCapturedPost(db, "bm-1")).toBe(false);
  });
});
