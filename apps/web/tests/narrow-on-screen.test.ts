import { describe, expect, it } from "vitest";
import { noFilters, type Filters } from "@shoebox/core/search/filters";
import { narrowOnScreen } from "../app/library/narrow-on-screen";
import type { LibraryBookmark } from "../app/library/types";

function bookmark(id: string, fields: Partial<LibraryBookmark>): LibraryBookmark {
  return {
    id,
    title: id,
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
  bookmark("star", { favorite: true }),
  bookmark("noted", { note: "Ask about flour" }),
  bookmark("video", { type: "video", site: "YouTube" }),
  bookmark("needs", { needsDetails: true }),
];
const ids = (l: LibraryBookmark[]) => l.map((b) => b.id);
const f = (more: Partial<Filters>): Filters => ({ ...noFilters, ...more });

describe("narrowOnScreen (Issue #126)", () => {
  it("keeps the list when nothing changed", () => {
    expect(narrowOnScreen(list, noFilters, noFilters)).toBe(list);
  });

  it("hides what a new switch or choice leaves out, at once", () => {
    expect(ids(narrowOnScreen(list, noFilters, f({ favorite: true })))).toEqual(["star"]);
    expect(ids(narrowOnScreen(list, noFilters, f({ notes: true })))).toEqual(["noted"]);
    expect(ids(narrowOnScreen(list, noFilters, f({ needs: true })))).toEqual(["needs"]);
    expect(ids(narrowOnScreen(list, noFilters, f({ types: ["video"] })))).toEqual(["video"]);
    expect(ids(narrowOnScreen(list, noFilters, f({ sites: ["youtube"] })))).toEqual(["video"]);
    expect(ids(narrowOnScreen(list, noFilters, f({ types: ["other"] })))).toEqual([
      "star",
      "noted",
      "needs",
    ]);
  });

  it("narrows on top of filters the server already applied", () => {
    const fromServer = f({ types: ["video", "other"] });
    expect(ids(narrowOnScreen(list, fromServer, f({ types: ["video"] })))).toEqual(["video"]);
  });

  it("waits for the server when the screen doesn't have the bookmarks", () => {
    // Taking a filter off, a wider choice, a category, a date or Archived.
    expect(narrowOnScreen(list, f({ favorite: true }), noFilters)).toBe(list);
    expect(narrowOnScreen(list, f({ types: ["video"] }), f({ types: ["video", "pdf"] }))).toBe(
      list,
    );
    expect(narrowOnScreen(list, noFilters, f({ categories: ["c1"] }))).toBe(list);
    expect(narrowOnScreen(list, noFilters, f({ date: "2021" }))).toBe(list);
    expect(narrowOnScreen(list, noFilters, f({ archived: true }))).toBe(list);
  });
});

describe("narrowOnScreen leaves the server's own filtering alone", () => {
  it("doesn't filter again by what the server already applied", () => {
    // The server knows better, for example a star saved a moment ago.
    expect(narrowOnScreen(list, f({ favorite: true }), f({ favorite: true }))).toBe(list);
    expect(
      ids(narrowOnScreen(list, f({ favorite: true }), f({ favorite: true, notes: true }))),
    ).toEqual(["noted"]);
  });
});
