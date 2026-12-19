import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { readRedditPage } from "../src/enrich/reddit-page";

const html = readFileSync(
  new URL("../../../tests/fixtures/reddit/post.html", import.meta.url),
  "utf8",
);

describe("Reading a Reddit post from its page (spec 3, RED-1, RED-3)", () => {
  const { document } = parseHTML(html);
  const capture = readRedditPage(document)!;

  it("reads the post's details", () => {
    expect(capture.post).toMatchObject({
      redditId: "abc123",
      title: "My first sourdough loaf",
      subreddit: "r/Sourdough",
      author: "breadfan",
      postType: "image",
      score: 1234,
      commentCount: 6,
      flair: "Help",
      nsfw: false,
      postedAt: "2026-12-01T10:00:00.000Z",
      images: ["https://i.redd.it/loaf.jpg"],
    });
    expect(capture.post.body).toMatch(/^Fed the starter for a week/);
  });

  it("reads the comments as a tree, including ones kept in templates", () => {
    expect(capture.comments.map((c) => [c.id, c.parent, c.depth])).toEqual([
      ["c1", null, 0],
      ["c2", "c1", 1],
      ["c3", "c2", 2],
      ["c4", null, 0],
      ["c5", null, 0],
      ["c6", "c5", 1],
    ]);
    // A comment's text never includes its replies' text.
    expect(capture.comments[0]!.body).toBe("Great crumb! Try https://example.org/flour-guide.");
    expect(capture.comments[0]!.postedAt).toBe("2026-12-01T11:00:00.000Z");
    expect(capture.comments[1]).toMatchObject({ author: "breadfan", score: 10, body: "Thanks!" });
  });

  it("lists the links mentioned, but not Reddit's own sub and user pages (RED-3)", () => {
    expect(capture.links).toEqual([
      { url: "https://example.com/recipe", commentId: null, text: "this page" },
      { url: "https://example.org/flour-guide", commentId: "c1", text: null },
      { url: "https://example.net/hydration", commentId: "c3", text: "hydration" },
    ]);
  });

  it("finds nothing on a page without a post", () => {
    expect(readRedditPage(parseHTML("<p>Reddit</p>").document)).toBeNull();
  });
});
