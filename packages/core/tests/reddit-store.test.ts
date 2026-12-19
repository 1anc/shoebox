import { describe, expect, it } from "vitest";
import type { RedditComment } from "../src/enrich/reddit-page";
import { mergeComments, nextRecapture, readCapture } from "../src/enrich/reddit-store";

const comment = (id: string, body: string, extra: Partial<RedditComment> = {}): RedditComment => ({
  id,
  parent: null,
  depth: 0,
  author: "someone",
  body,
  score: 1,
  postedAt: null,
  edited: false,
  ...extra,
});

describe("a capture sent by a device (spec 3)", () => {
  it("keeps what's well formed and drops the rest", () => {
    const capture = readCapture({
      post: {
        redditId: "abc123",
        title: "Loaf",
        postType: "sculpture",
        score: "12",
        linkedUrl: "javascript:alert(1)",
        images: ["https://i.redd.it/a.jpg", "data:x", 5],
        nsfw: "yes",
      },
      comments: [
        { id: "c1", parent: "t3_x/../..", body: "Hi", depth: 999, edited: true },
        { id: "c1", body: "again" },
        { id: "../evil", body: "no" },
        "nonsense",
      ],
      links: [
        { url: "https://example.com/a", commentId: "c1", text: "A" },
        { url: "ftp://example.com/b" },
        { url: "https://www.reddit.com/r/Sourdough/" },
      ],
    });
    expect(capture?.post).toMatchObject({
      redditId: "abc123",
      title: "Loaf",
      postType: "text",
      score: null,
      linkedUrl: null,
      images: ["https://i.redd.it/a.jpg"],
      nsfw: false,
    });
    expect(capture?.comments).toEqual([
      comment("c1", "Hi", { depth: 100, edited: true, author: null, score: null }),
    ]);
    expect(capture?.links).toEqual([{ url: "https://example.com/a", commentId: "c1", text: "A" }]);
  });

  it("refuses something that isn't a post", () => {
    expect(readCapture(null)).toBeNull();
    expect(readCapture({ post: { title: "No id" } })).toBeNull();
    expect(readCapture({ post: { redditId: "../x" } })).toBeNull();
  });
});

describe("capturing a post again (spec 3, re-capture)", () => {
  it("adds new comments and keeps the ones Reddit didn't show this time", () => {
    const merged = mergeComments(
      [comment("a", "First"), comment("b", "Second")],
      [comment("a", "First, edited", { edited: true }), comment("c", "New")],
    );
    expect(merged.map((c) => [c.id, c.body])).toEqual([
      ["a", "First, edited"],
      ["c", "New"],
      ["b", "Second"],
    ]);
  });

  it("keeps the text of a comment deleted on Reddit, marked removed", () => {
    const merged = mergeComments(
      [comment("a", "Worth keeping")],
      [comment("a", "[removed]", { author: "[deleted]" })],
    );
    expect(merged).toEqual([comment("a", "Worth keeping", { removedUpstream: true })]);
    // And it stays marked on later captures.
    expect(mergeComments(merged, [comment("a", "[deleted]")])[0]).toMatchObject({
      body: "Worth keeping",
      removedUpstream: true,
    });
  });

  it("plans captures about 1 and 7 days after saving, then stops", () => {
    const saved = new Date("2026-12-01T10:00:00Z");
    expect(nextRecapture(saved, saved)?.toISOString()).toBe("2026-12-02T10:00:00.000Z");
    expect(nextRecapture(saved, new Date("2026-12-02T10:30:00Z"))?.toISOString()).toBe(
      "2026-12-08T10:00:00.000Z",
    );
    expect(nextRecapture(saved, new Date("2026-12-08T10:00:00Z"))).toBeNull();
  });
});
