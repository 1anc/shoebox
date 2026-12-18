import { describe, expect, it } from "vitest";
import { cleanLink, findFirstLink, normalizeLink, siteName } from "../src/url";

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
