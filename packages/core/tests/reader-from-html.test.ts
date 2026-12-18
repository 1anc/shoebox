import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readerFromHtml } from "../src/enrich/reader-from-html";
import { wantsReaderText } from "../src/enrich/read-page-job";

const article = readFileSync(new URL("./fixtures/article.html", import.meta.url), "utf8");
const URL_ = "https://www.theperfectloaf.com/keeping-a-starter/";

describe("Reader text from a page (spec 6.1, architecture pattern 11)", () => {
  const read = readerFromHtml(article, URL_);

  it("finds the article and its details", () => {
    expect(read?.doc.title).toMatch(/^Keeping a starter alive/);
    expect(read?.doc.byline).toBe("By Maurizio Leo");
    expect(read?.doc.publishedAt).toBe("2026-03-02T08:00:00.000Z");
    expect(read?.language).toBe("en");
    expect(read?.doc.wordCount).toBeGreaterThan(80);
    expect(read?.snippet).toMatch(/fridge/);
  });

  it("leaves out menus, footers, scripts and frames", () => {
    const json = JSON.stringify(read?.doc);
    for (const gone of ["Recipes", "Privacy", "tracker", "ads.example", "steal", "javascript:"]) {
      expect(json).not.toContain(gone);
    }
    expect(read?.text).not.toContain("window.tracker");
  });

  it("keeps text, links, styles, lists, pictures, quotes and code as plain blocks", () => {
    const blocks = read?.doc.blocks ?? [];
    // The title isn't repeated as the first heading.
    expect(blocks[0]?.kind).not.toBe("heading");
    expect(blocks).toContainEqual({
      kind: "paragraph",
      content: [
        { text: "A starter kept in the fridge needs far less care than most guides suggest. " },
        { text: "Feed it once a week", bold: true },
        expect.objectContaining({ text: expect.stringMatching(/^ and it will be ready/) }),
      ],
    });
    const links = blocks.flatMap((b) => ("content" in b ? b.content : [])).filter((r) => r.href);
    expect(links).toEqual([{ text: "flour guide", href: "https://www.theperfectloaf.com/flour" }]);
    expect(blocks).toContainEqual({
      kind: "heading",
      level: 2,
      content: [{ text: "The weekly routine" }],
    });
    expect(blocks).toContainEqual({
      kind: "list",
      ordered: true,
      items: [
        [{ text: "Take the jar out the night before you bake." }],
        [
          { text: "Feed it 1:5:5 with " },
          { text: "whole rye", italic: true },
          { text: " and water." },
        ],
        [{ text: "Use it at its peak, then put the rest back." }],
      ],
    });
    expect(blocks).toContainEqual({
      kind: "list",
      ordered: false,
      items: [[{ text: "Warm water in winter." }]],
    });
    expect(blocks).toContainEqual({
      kind: "image",
      src: "https://www.theperfectloaf.com/img/jar.jpg",
      alt: "A jar of starter",
      caption: "Day four, just before feeding.",
    });
    expect(blocks.filter((b) => b.kind === "image")).toHaveLength(1);
    expect(blocks).toContainEqual({
      kind: "quote",
      content: [{ text: "A sluggish starter is almost always a cold starter." }],
    });
    expect(blocks).toContainEqual({ kind: "code", text: "starter : flour : water = 1 : 5 : 5" });
  });

  it("gives nothing for a page without an article", () => {
    const login =
      "<html><body><form><input name=email><button>Sign in</button></form></body></html>";
    expect(readerFromHtml(login, "https://example.com/login")).toBeNull();
  });

  it("leaves Reddit and non-web pages to their own Reader", () => {
    expect(wantsReaderText(URL_, "text/html; charset=utf-8")).toBe(true);
    expect(wantsReaderText("https://old.reddit.com/r/x/comments/1/a/", "text/html")).toBe(false);
    expect(wantsReaderText("https://example.com/a.pdf", "application/pdf")).toBe(false);
  });
});
