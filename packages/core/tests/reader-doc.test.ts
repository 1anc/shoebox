import { describe, expect, it } from "vitest";
import { parseReaderDoc, readingMinutes, safeHref } from "../src/enrich/reader-doc";

describe("Reader document (spec 6.1, architecture pattern 11)", () => {
  it("keeps only http and https links", () => {
    expect(safeHref("https://a.example/x")).toBe("https://a.example/x");
    expect(safeHref("/flour", "https://a.example/levain")).toBe("https://a.example/flour");
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
    expect(safeHref("data:text/html,hi")).toBeUndefined();
    expect(safeHref("")).toBeUndefined();
    expect(safeHref(42)).toBeUndefined();
  });

  it("rounds reading time to whole minutes, at least one", () => {
    expect(readingMinutes(0)).toBe(1);
    expect(readingMinutes(640)).toBe(3);
  });

  it("drops anything that isn't a known block, link or style", () => {
    const doc = parseReaderDoc({
      version: 1,
      title: " Starter ",
      url: "https://a.example/levain",
      wordCount: 12,
      publishedAt: "not a date",
      blocks: [
        { kind: "paragraph", content: [{ text: "Feed it", href: "javascript:x", onclick: "x" }] },
        { kind: "script", text: "alert(1)" },
        { kind: "image", src: "javascript:alert(1)", alt: "x" },
        { kind: "image", src: "https://a.example/jar.jpg", alt: "Jar", caption: "Day 4" },
        { kind: "heading", level: 1, content: [{ text: "Routine" }] },
        { kind: "list", items: [[{ text: "one" }], [], "two"] },
        { kind: "paragraph", content: [] },
      ],
    });
    expect(doc).toEqual({
      version: 1,
      title: "Starter",
      url: "https://a.example/levain",
      wordCount: 12,
      blocks: [
        { kind: "paragraph", content: [{ text: "Feed it" }] },
        { kind: "image", src: "https://a.example/jar.jpg", alt: "Jar", caption: "Day 4" },
        { kind: "heading", level: 2, content: [{ text: "Routine" }] },
        { kind: "list", ordered: false, items: [[{ text: "one" }]] },
      ],
    });
  });

  it("refuses files that aren't Reader documents", () => {
    expect(parseReaderDoc(null)).toBeNull();
    expect(parseReaderDoc({ version: 2, blocks: [] })).toBeNull();
    expect(parseReaderDoc({ version: 1, blocks: [{ kind: "nope" }] })).toBeNull();
  });
});
