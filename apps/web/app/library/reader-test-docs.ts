import type { ReaderDoc } from "@shoebox/core/enrich/reader-doc";

/**
 * Made-up Reader text for the browser tests, keyed by test bookmark id
 * (test-library.ts). Used only when SHOEBOX_TEST_LIBRARY is "1" and the copy
 * has no Supabase, so never in previews or live.
 */
export const testReaderDocs: Record<string, ReaderDoc> = {
  levain: {
    version: 1,
    title: "How to keep a sourdough starter alive when you bake once a week",
    byline: "Maurizio Leo",
    publishedAt: "2026-03-02T00:00:00Z",
    url: "https://www.theperfectloaf.com/levain",
    wordCount: 640,
    blocks: [
      {
        kind: "paragraph",
        content: [
          { text: "A starter kept in the fridge needs far less care than most guides suggest. " },
          { text: "Feed it once a week", bold: true },
          { text: " and it will be ready on baking day." },
        ],
      },
      { kind: "heading", level: 2, content: [{ text: "The weekly routine" }] },
      {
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
      },
      { kind: "quote", content: [{ text: "A sluggish starter is almost always a cold starter." }] },
      { kind: "code", text: "starter : flour : water = 1 : 5 : 5" },
      {
        kind: "paragraph",
        content: [
          { text: "More in the " },
          { text: "flour guide", href: "https://www.theperfectloaf.com/flour" },
          { text: "." },
        ],
      },
    ],
  },
};
