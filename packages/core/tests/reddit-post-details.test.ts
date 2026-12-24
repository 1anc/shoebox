import { describe, expect, it } from "vitest";
import { fetchDetailsJob } from "../src/enrich/fetch-details-job";
import type { RedditCapture } from "../src/enrich/reddit-page";
import {
  cleanTitle,
  fillFromCapturedPost,
  isStandInTitle,
} from "../src/enrich/reddit-post-details";
import { storeRedditCapture } from "../src/enrich/reddit-store";
import type { FileStore } from "../src/storage";

const SHARE = "https://www.reddit.com/r/Sourdough/s/AbCdEf123";
const POST = "https://www.reddit.com/r/Sourdough/comments/1abc23/my_first_loaf/";
type Db = Parameters<typeof fillFromCapturedPost>[0];
type Row = Record<string, unknown>;

/**
 * A stand-in for the owner-scoped helper with the tables these paths use. It
 * applies the filters a change carries (id, unchanged title, not done) like
 * the database would, and can refuse the post key as already taken.
 */
function fakeDb(bookmark: Row, captured: Row | null, options: { keyTaken?: boolean } = {}) {
  const row: Row = {
    id: "bm-1",
    title: "",
    description: "",
    type: "reddit",
    deleted_at: null,
    saved_at: "2026-12-23T00:00:00Z",
    ...bookmark,
  };
  let post = captured;
  const jobs: Row[] = [];
  const db = {
    ownerId: "owner-a",
    select: (table: string) => {
      const answer = () =>
        table === "reddit_posts" ? post : table === "mentioned_links" ? [] : { ...row };
      const chain = {
        eq: () => chain,
        maybeSingle: async () => ({ data: answer(), error: null }),
        then: (resolve: (v: unknown) => void) => resolve({ data: answer(), error: null }),
      };
      return chain;
    },
    update: (table: string, patch: Row) => {
      const checks: ((r: Row) => boolean)[] = [];
      const chain = {
        eq: (column: string, value: unknown) => {
          if (column !== "id" && column !== "bookmark_id") checks.push((r) => r[column] === value);
          return chain;
        },
        neq: (column: string, value: unknown) => {
          checks.push((r) => r[column] !== value);
          return chain;
        },
        then: (resolve: (v: unknown) => void) => {
          if (table === "reddit_posts") {
            post = { ...post, ...patch };
            return resolve({ error: null });
          }
          if (options.keyTaken && "normalized_url" in patch) {
            return resolve({ error: { code: "23505", message: "duplicate key" } });
          }
          if (checks.every((check) => check(row))) Object.assign(row, patch);
          resolve({ error: null });
        },
      };
      return chain;
    },
    insert: async (table: string, values: Row) => {
      if (table === "jobs") jobs.push(values);
      if (table === "reddit_posts") post = values;
      return { error: null };
    },
    insertMany: async () => ({ error: null }),
  };
  return { db: db as unknown as Db, row, jobs };
}

const captured = {
  reddit_id: "1xyz9q",
  title: "Why did my loaf collapse?",
  subreddit: "r/Sourdough",
};
const blocked = () => Promise.reject(new Error("403"));
const files: FileStore = {
  put: async () => {},
  get: async () => null,
  remove: async () => {},
  signedUrl: async () => "",
};
const capture: RedditCapture = {
  post: {
    redditId: "1xyz9q",
    title: "Why did my loaf collapse?",
    subreddit: "r/Sourdough",
    author: "baker",
    body: "",
    postType: "text",
    linkedUrl: null,
    score: 1,
    commentCount: 1,
    flair: null,
    nsfw: false,
    postedAt: null,
    images: [],
  },
  comments: [],
  links: [],
};

describe("a Reddit bookmark takes its details from the captured post (Issue #142, DET-1)", () => {
  it("fills a share link the server couldn't open: title, subreddit, post key, done", async () => {
    const { db, row } = fakeDb({ url: SHARE, processing_state: "needs_details" }, captured);
    expect(await fillFromCapturedPost(db, "bm-1")).toBe(true);
    expect(row).toMatchObject({
      title: "Why did my loaf collapse?",
      site_name: "r/Sourdough",
      normalized_url: "reddit.com/comments/1xyz9q",
      processing_state: "done",
    });
  });

  it("server first, capture later: the job leaves it needing details, keeping the capture asks the AI", async () => {
    const { db, row, jobs } = fakeDb({ url: SHARE, processing_state: "pending" }, null);
    await fetchDetailsJob(db, "bm-1", blocked);
    expect(row.processing_state).toBe("needs_details");
    // No title at all yet: suggestions wait for the real one.
    expect(jobs).toEqual([]);
    await storeRedditCapture(db, files, "bm-1", capture, "phone");
    expect(row).toMatchObject({ title: "Why did my loaf collapse?", processing_state: "done" });
    expect(jobs).toContainEqual({ type: "suggest_categories", bookmark_id: "bm-1" });
  });

  it("capture first, server later: the server's refused try doesn't undo it", async () => {
    const { db, row } = fakeDb({ url: SHARE, processing_state: "pending" }, null);
    await storeRedditCapture(db, files, "bm-1", capture, "phone");
    expect(row.processing_state).toBe("done");
    await fetchDetailsJob(db, "bm-1", blocked);
    expect(row).toMatchObject({ title: "Why did my loaf collapse?", processing_state: "done" });
  });

  it("the job uses a capture that is already there", async () => {
    const { db, row, jobs } = fakeDb({ url: SHARE, processing_state: "pending" }, captured);
    await fetchDetailsJob(db, "bm-1", blocked);
    expect(row).toMatchObject({ title: "Why did my loaf collapse?", processing_state: "done" });
    expect(jobs).toContainEqual({ type: "suggest_categories", bookmark_id: "bm-1" });
  });

  it("keeps the comments even if filling the details fails", async () => {
    const { db } = fakeDb({ url: SHARE, processing_state: "needs_details" }, null);
    const broken = {
      ...db,
      select: (table: string) =>
        table === "bookmarks" && broken.calls++ > 0
          ? {
              eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "down" } }) }),
            }
          : db.select(table as never, ""),
      calls: 0,
    } as unknown as Db & { calls: number };
    await expect(storeRedditCapture(broken, files, "bm-1", capture, "phone")).resolves.toEqual({
      commentsSaved: 0,
      linksAdded: 0,
    });
  });

  it("replaces stand-in titles but keeps one the owner typed", async () => {
    for (const title of [
      "",
      SHARE,
      "Reddit - The heart of the internet",
      "My first loaf",
      "Why did my", // made from a followed post address's words
    ]) {
      const url = title === "My first loaf" ? POST : SHARE;
      const { db, row } = fakeDb({ url, title, processing_state: "needs_details" }, captured);
      await fillFromCapturedPost(db, "bm-1");
      expect(row.title).toBe("Why did my loaf collapse?");
    }
    const typed = fakeDb(
      { url: POST, title: "Bread notes", processing_state: "needs_details" },
      captured,
    );
    await fillFromCapturedPost(typed.db, "bm-1");
    expect(typed.row).toMatchObject({ title: "Bread notes", processing_state: "done" });
  });

  it("gives the post key only when the capture plainly is that post", async () => {
    const otherSub = fakeDb(
      { url: SHARE, processing_state: "needs_details" },
      { ...captured, subreddit: "r/Baking" },
    );
    await fillFromCapturedPost(otherSub.db, "bm-1");
    expect(otherSub.row.normalized_url).toBeUndefined();
    const oddId = fakeDb(
      { url: SHARE, processing_state: "needs_details" },
      { ...captured, reddit_id: "t3_x" },
    );
    await fillFromCapturedPost(oddId.db, "bm-1");
    expect(oddId.row.normalized_url).toBeUndefined();
    const postLink = fakeDb({ url: POST, processing_state: "needs_details" }, captured);
    await fillFromCapturedPost(postLink.db, "bm-1");
    expect(postLink.row.normalized_url).toBeUndefined();
  });

  it("is still filled under its own key when that post is already saved (no merge)", async () => {
    const { db, row } = fakeDb({ url: SHARE, processing_state: "needs_details" }, captured, {
      keyTaken: true,
    });
    expect(await fillFromCapturedPost(db, "bm-1")).toBe(true);
    expect(row).toMatchObject({ title: "Why did my loaf collapse?", processing_state: "done" });
    expect(row.normalized_url).toBeUndefined();
  });

  it("only takes a well-formed subreddit as the site name", async () => {
    const { db, row } = fakeDb(
      { url: SHARE, processing_state: "needs_details", site_name: "reddit.com" },
      { ...captured, subreddit: "Bank of\nsomething" },
    );
    await fillFromCapturedPost(db, "bm-1");
    expect(row.site_name).toBe("reddit.com");
  });

  it("does nothing when done, in Trash, with no capture, a general title, or not Reddit", async () => {
    const cases: [Row, Row | null][] = [
      [{ url: SHARE, processing_state: "done", title: "Kept" }, captured],
      [
        { url: SHARE, processing_state: "needs_details", deleted_at: "2026-12-24T00:00:00Z" },
        captured,
      ],
      [{ url: SHARE, processing_state: "needs_details" }, null],
      [
        { url: SHARE, processing_state: "needs_details" },
        { ...captured, title: "Reddit - Dive into anything" },
      ],
      [{ url: "https://example.com/a", processing_state: "needs_details" }, captured],
    ];
    for (const [bookmark, post] of cases) {
      const { db, row } = fakeDb(bookmark, post);
      const before = { ...row };
      expect(await fillFromCapturedPost(db, "bm-1")).toBe(false);
      expect(row).toEqual(before);
    }
  });

  it("cleans a captured title to one line", () => {
    expect(cleanTitle("  Loaf\n\tnotes\u202e  ")).toBe("Loaf notes");
    expect(cleanTitle("x".repeat(500))).toHaveLength(300);
    expect(isStandInTitle("Bread notes", POST, "Why did my loaf collapse?")).toBe(false);
  });
});
