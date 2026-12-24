import { describe, expect, it } from "vitest";
import type { FetchedPage } from "../src/enrich/fetch-page";
import { fetchDetailsJob } from "../src/enrich/fetch-details-job";
import {
  isGeneralRedditTitle,
  readRedditLink,
  redditDetails,
  redditDetailsFromAddress,
  redditDetailsFromOembed,
  redditOembedAddress,
} from "../src/enrich/reddit";

const POST = "https://www.reddit.com/r/Sourdough/comments/1abc23/my_first_loaf_after_three_months/";

/** Reddit as servers see it: a general page titled "Reddit" (bug #72). */
const GENERAL_PAGE: FetchedPage = {
  finalUrl: "https://www.reddit.com/",
  status: 200,
  contentType: "text/html",
  html: "<head><title>Reddit - Dive into anything</title></head>",
};

function fakeFetch(answers: Record<string, FetchedPage | Error>) {
  const asked: string[] = [];
  const fetcher = (link: string) => {
    asked.push(link);
    const answer = answers[link] ?? new Error("not reachable");
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  };
  return { fetcher, asked };
}

describe("Reddit links (spec 3)", () => {
  it("reads what a link points at from its address", () => {
    expect(readRedditLink(POST)).toEqual({
      kind: "post",
      subreddit: "r/Sourdough",
      postId: "1abc23",
      slug: "my_first_loaf_after_three_months",
    });
    expect(readRedditLink(`${POST}comment/xyz9/`)).toMatchObject({
      kind: "post",
      postId: "1abc23",
    });
    expect(readRedditLink("https://old.reddit.com/r/Sourdough/")).toEqual({
      kind: "subreddit",
      subreddit: "r/Sourdough",
    });
    expect(readRedditLink("https://www.reddit.com/r/Sourdough/s/AbC123")).toEqual({
      kind: "share",
    });
    expect(readRedditLink("https://redd.it/1abc23")).toEqual({ kind: "share" });
    expect(readRedditLink("https://www.reddit.com/user/spez/")).toEqual({
      kind: "user",
      user: "spez",
    });
    expect(readRedditLink("https://www.reddit.com/user/spez/comments/9x/a_post/")).toMatchObject({
      kind: "post",
      subreddit: "u/spez",
    });
    expect(readRedditLink("https://example.com/r/Sourdough/")).toBeNull();
  });

  it("makes a title from the address", () => {
    expect(redditDetailsFromAddress(POST)).toEqual({
      title: "My first loaf after three months",
      description: "",
      siteName: "r/Sourdough",
      type: "reddit",
    });
    expect(redditDetailsFromAddress("https://www.reddit.com/r/Sourdough/")).toMatchObject({
      title: "r/Sourdough",
      siteName: "Reddit",
    });
    // A post link without its title words says too little.
    expect(redditDetailsFromAddress("https://www.reddit.com/comments/1abc23/")).toBeNull();
  });

  // Bug #72: Reddit's general page title said nothing about the bookmark.
  it("treats Reddit's general titles as no title, and keeps real ones", () => {
    for (const t of ["Reddit", "reddit", "Reddit - Dive into anything", "Blocked", ""]) {
      expect(isGeneralRedditTitle(t)).toBe(true);
    }
    expect(isGeneralRedditTitle("Blocked drains: what worked for me")).toBe(false);
    expect(isGeneralRedditTitle("r/Sourdough")).toBe(false);
  });

  it("asks oEmbed only for posts, and reads its answer", () => {
    expect(redditOembedAddress(POST)).toBe(
      `https://www.reddit.com/oembed?url=${encodeURIComponent(POST)}`,
    );
    expect(redditOembedAddress("https://www.reddit.com/r/Sourdough/")).toBeNull();
    const json = JSON.stringify({ title: "My first loaf &amp; crumb shot", author_name: "baker" });
    expect(redditDetailsFromOembed(json, POST)).toEqual({
      title: "My first loaf & crumb shot",
      description: "",
      siteName: "r/Sourdough",
      type: "reddit",
    });
    expect(redditDetailsFromOembed("not json", POST)).toBeNull();
    expect(redditDetailsFromOembed(JSON.stringify({ title: "Reddit" }), POST)).toBeNull();
  });
});

describe("the server's one try at Reddit (spec 3, route 3)", () => {
  it("uses Reddit's oEmbed title when it answers", async () => {
    const { fetcher, asked } = fakeFetch({
      [redditOembedAddress(POST)!]: {
        finalUrl: "",
        status: 200,
        contentType: "application/json",
        html: JSON.stringify({ title: "My first loaf after 3 months!" }),
      },
    });
    const found = await redditDetails(POST, fetcher);
    expect(found.complete).toBe(true);
    expect(found.details).toMatchObject({
      title: "My first loaf after 3 months!",
      siteName: "r/Sourdough",
    });
    expect(asked).toHaveLength(1);
  });

  it("falls back to the address when Reddit blocks the server", async () => {
    const { fetcher } = fakeFetch({
      [redditOembedAddress(POST)!]: { ...GENERAL_PAGE, status: 403, html: "" },
      [POST]: GENERAL_PAGE,
    });
    const found = await redditDetails(POST, fetcher);
    expect(found.complete).toBe(false);
    expect(found.details?.title).toBe("My first loaf after three months");
  });

  it("never throws, even when nothing answers", async () => {
    const { fetcher } = fakeFetch({});
    const found = await redditDetails(POST, fetcher);
    expect(found).toMatchObject({
      complete: false,
      details: { title: "My first loaf after three months" },
    });
  });

  it("gives a subreddit its name, and calls that complete (bug #72)", async () => {
    const sub = "https://www.reddit.com/r/Sourdough/";
    const { fetcher } = fakeFetch({ [sub]: GENERAL_PAGE });
    const found = await redditDetails(sub, fetcher);
    expect(found).toMatchObject({ complete: true, details: { title: "r/Sourdough" } });
  });

  it("uses the page's own title when Reddit shows it", async () => {
    const sub = "https://www.reddit.com/r/Sourdough/";
    const { fetcher } = fakeFetch({
      [sub]: {
        ...GENERAL_PAGE,
        finalUrl: sub,
        html: '<head><meta property="og:title" content="r/Sourdough: bread for everyone"></head>',
      },
    });
    const found = await redditDetails(sub, fetcher);
    expect(found.details).toMatchObject({
      title: "r/Sourdough: bread for everyone",
      siteName: "Reddit",
    });
  });

  it("follows a share link to the post first", async () => {
    const share = "https://www.reddit.com/r/Sourdough/s/AbC123";
    const { fetcher, asked } = fakeFetch({
      [share]: { ...GENERAL_PAGE, finalUrl: POST },
    });
    const found = await redditDetails(share, fetcher);
    expect(found.finalUrl).toBe(POST);
    expect(found.details?.title).toBe("My first loaf after three months");
    expect(asked[1]).toBe(redditOembedAddress(POST));
  });
});

describe("the details job for a Reddit link", () => {
  /** A stand-in for the owner-scoped database helper, recording the change. */
  function fakeOwnerDb(url: string) {
    const patches: Record<string, unknown>[] = [];
    const inserted: Record<string, unknown>[] = [];
    let table = "";
    const chain = {
      eq: () => chain,
      neq: () => chain,
      maybeSingle: async () => ({
        // No captured post: these tests are about the server's own try.
        data:
          table === "reddit_posts"
            ? null
            : { id: "bm-1", url, title: "", description: "", type: "reddit" },
        error: null,
      }),
      then: (resolve: (v: unknown) => void) => resolve({ error: null }),
    };
    const db = {
      select: (name: string) => {
        table = name;
        return chain;
      },
      update: (_table: string, patch: Record<string, unknown>) => {
        patches.push(patch);
        return chain;
      },
      insert: async (_table: string, row: Record<string, unknown>) => {
        inserted.push(row);
        return { error: null };
      },
    };
    return { db: db as unknown as Parameters<typeof fetchDetailsJob>[0], patches, inserted };
  }

  it('keeps a title from the address and marks "needs details", without a retry', async () => {
    const { db, patches } = fakeOwnerDb(POST);
    const blocked = () => Promise.reject(new Error("blocked"));
    // Resolves rather than throwing, so the worker doesn't retry (spec 3, route 3).
    await expect(fetchDetailsJob(db, "bm-1", blocked)).resolves.toBeUndefined();
    expect(patches).toEqual([
      {
        title: "My first loaf after three months",
        description: "",
        site_name: "r/Sourdough",
        type: "reddit",
        processing_state: "needs_details",
      },
    ]);
  });
  it("gives a followed share link its post's duplicate key (Issue #61)", async () => {
    const share = "https://www.reddit.com/r/Sourdough/s/AbC123";
    const { db, patches } = fakeOwnerDb(share);
    const { fetcher } = fakeFetch({ [share]: { ...GENERAL_PAGE, finalUrl: POST } });
    await fetchDetailsJob(db, "bm-1", fetcher);
    expect(patches).toContainEqual({ normalized_url: "reddit.com/comments/1abc23" });
  });

  // Found on the save sheet's preview: Reddit saves never got AI suggestions.
  it("asks the AI for category suggestions, like any other link (spec 4.4)", async () => {
    const { db, inserted } = fakeOwnerDb(POST);
    await fetchDetailsJob(db, "bm-1", () => Promise.reject(new Error("blocked")));
    expect(inserted).toContainEqual({ type: "suggest_categories", bookmark_id: "bm-1" });
  });

  it("leaves other links' keys alone", async () => {
    const { db, patches } = fakeOwnerDb(POST);
    await fetchDetailsJob(db, "bm-1", () => Promise.reject(new Error("blocked")));
    expect(patches.some((p) => "normalized_url" in p)).toBe(false);
  });
});
