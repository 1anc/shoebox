import { describe, expect, it } from "vitest";
import { cleanLink, findFirstLink, linkPlace, normalizeLink, siteName } from "../src/url";

describe("clean links (spec 2.3b)", () => {
  it("LINK-1: removes utm_ and fbclid but keeps the rest", () => {
    expect(cleanLink("https://example.com/a?utm_source=x&id=7&fbclid=abc")).toBe(
      "https://example.com/a?id=7",
    );
  });

  it("keeps a YouTube start time but drops its share code", () => {
    expect(cleanLink("https://youtu.be/dQw4w9WgXcQ?si=abc&t=42")).toBe(
      "https://youtu.be/dQw4w9WgXcQ?t=42",
    );
  });

  it("keeps unknown parameters, such as a search query", () => {
    expect(cleanLink("https://shop.example/search?q=tent&page=2")).toBe(
      "https://shop.example/search?q=tent&page=2",
    );
  });

  it("adds https:// to a link typed without it", () => {
    expect(cleanLink("www.nature.com/articles/x")).toBe("https://www.nature.com/articles/x");
  });
});

describe("the duplicate key", () => {
  it("treats http/https, www., a trailing slash, #parts and parameter order as the same link", () => {
    const key = normalizeLink("https://www.Example.com/a/?b=2&a=1#top");
    expect(normalizeLink("http://example.com/a?a=1&b=2")).toBe(key);
    expect(normalizeLink("https://example.com/a?a=1&b=2&utm_source=x")).toBe(key);
  });

  it("keeps different pages apart", () => {
    expect(normalizeLink("https://example.com/a")).not.toBe(normalizeLink("https://example.com/b"));
  });
});

describe("the duplicate key of a Reddit post (Issue #61)", () => {
  const key = "reddit.com/comments/1abc23";

  it("is the post ID, whichever app or link form it came from", () => {
    for (const link of [
      "https://www.reddit.com/r/BuyFromEU/comments/1abc23/mistral_5_flash/",
      "https://www.reddit.com/r/BuyFromEU/comments/1abc23/mistral_5_flash/?share_id=x&utm_source=share",
      "https://reddit.com/r/buyfromeu/comments/1abc23",
      "https://old.reddit.com/r/BuyFromEU/comments/1abc23/mistral_5_flash/",
      "https://m.reddit.com/r/BuyFromEU/comments/1abc23/",
      "https://np.reddit.com/r/BuyFromEU/comments/1ABC23",
      "https://www.reddit.com/comments/1abc23",
      "https://redd.it/1abc23",
      "https://share.redd.it/preview/post/1abc23",
      "https://www.reddit.com/gallery/1abc23",
      "https://www.reddit.com/user/someone/comments/1abc23/a_title/",
      // A single comment's link saves the whole post (spec 3, "Reddit links").
      "https://www.reddit.com/r/BuyFromEU/comments/1abc23/comment/k9x8y7z/",
      "https://www.reddit.com/r/BuyFromEU/comments/1abc23/mistral_5_flash/k9x8y7z/",
    ]) {
      expect(normalizeLink(link), link).toBe(key);
    }
  });

  it("keeps other Reddit links as they are, including share links until they are followed", () => {
    expect(normalizeLink("https://www.reddit.com/r/BuyFromEU/")).toBe("reddit.com/r/BuyFromEU");
    expect(normalizeLink("https://www.reddit.com/r/BuyFromEU/s/AbCd123")).toBe(
      "reddit.com/r/BuyFromEU/s/AbCd123",
    );
    expect(normalizeLink("https://i.redd.it/abc123.jpg")).toBe("i.redd.it/abc123.jpg");
    expect(normalizeLink("https://notreddit.com/comments/1abc23")).toBe(
      "notreddit.com/comments/1abc23",
    );
    expect(normalizeLink("https://www.reddit.com/r/a/comments/1abc23")).not.toBe(
      normalizeLink("https://www.reddit.com/r/a/comments/1abc24"),
    );
  });
});

describe("finding links in text", () => {
  it("finds the first link and leaves closing punctuation out", () => {
    expect(findFirstLink("see (https://example.com/x). and https://b.example/y")?.link).toBe(
      "https://example.com/x",
    );
  });

  it("finds a link typed without https://", () => {
    expect(findFirstLink("read www.example.com/post later")?.link).toBe("www.example.com/post");
  });

  it("finds nothing in plain text, even with a full stop between words", () => {
    expect(findFirstLink("Buy milk.Then call mum")).toBeNull();
  });

  it("names the site without www.", () => {
    expect(siteName("https://www.nature.com/x")).toBe("nature.com");
  });
});

// The same examples as supabase/tests/category-habits.sql.
describe("the place a link is from (Issue #137)", () => {
  it.each([
    ["https://www.theperfectloaf.com/levain", "theperfectloaf.com"],
    ["http://M.Example.com:8080/a?b=1", "example.com"],
    ["https://blog.example.com/a", "blog.example.com"],
    ["https://www.reddit.com/r/HomeLab/comments/1abc23/my_rack/", "r/homelab"],
    ["https://old.reddit.com/r/homelab", "r/homelab"],
    ["https://np.reddit.com/r/homelab/s/AbCd123", "r/homelab"],
    ["https://www.reddit.com/user/someone/comments/1abc23/", "reddit.com"],
    ["https://notreddit.com/r/homelab", "notreddit.com"],
    ["", ""],
  ])("%s is from %s", (link, place) => {
    expect(linkPlace(link)).toBe(place);
  });
});
