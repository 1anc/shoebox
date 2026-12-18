import { describe, expect, it } from "vitest";
import { quickFilter } from "../app/library/quick-filter";
import type { LibraryBookmark } from "../app/library/types";

function bookmark(id: string, fields: Partial<LibraryBookmark>): LibraryBookmark {
  return {
    id,
    title: "",
    url: `https://example.com/${id}`,
    site: "example.com",
    type: "link",
    savedAt: "2026-12-14T00:00:00Z",
    categories: [],
    tags: [],
    canFrame: false,
    ...fields,
  };
}

const list = [
  bookmark("a", { title: "Sourdough bread at home" }),
  bookmark("b", { title: "Hip mobility", note: "Ask about bread flour" }),
  bookmark("c", { title: "Rack build", url: "https://homelab.dev/rack", site: "homelab.dev" }),
];

describe("quickFilter", () => {
  it("keeps everything when nothing is typed", () => {
    expect(quickFilter(list, "  ")).toHaveLength(3);
  });

  it("matches titles and notes, ignoring upper and lower case", () => {
    expect(quickFilter(list, "BREAD").map((b) => b.id)).toEqual(["a", "b"]);
  });

  it("matches part of a word and the link", () => {
    expect(quickFilter(list, "homel").map((b) => b.id)).toEqual(["c"]);
  });

  it("needs every word to match", () => {
    expect(quickFilter(list, "bread flour").map((b) => b.id)).toEqual(["b"]);
  });
});
