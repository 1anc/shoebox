import { describe, expect, it } from "vitest";
import {
  applyBookmarkChange,
  applyInFavorites,
  inAnotherList,
} from "@/app/library/bookmark-changes";
import type { LibraryBookmark } from "@/app/library/types";

// What the list shows at once while the server confirms (architecture pattern 14).
const make = (id: string): LibraryBookmark => ({
  id,
  title: id,
  url: `https://example.com/${id}`,
  site: "example.com",
  type: "article",
  savedAt: "2026-12-19T00:00:00Z",
  categories: [],
  tags: [],
  canFrame: true,
});
const list = [make("a"), make("b"), make("c")];
const ids = (l: LibraryBookmark[]) => l.map((b) => b.id);

describe("inAnotherList", () => {
  const star = { id: "a", set: { favorite: true } };
  const hide = { id: "a", hide: true as const };
  const back = { put: make("a"), at: 0 };
  it("a star shows there too, and an archived bookmark is gone there too", () => {
    expect(inAnotherList(star, [])).toEqual(star);
    expect(inAnotherList(hide, [])).toEqual(hide);
    expect(inAnotherList({ many: [hide, back] }, [])).toEqual({ many: [hide] });
  });
  it("and is there again after Undo, without a place of its own", () => {
    expect(inAnotherList(hide, [back])).toBeNull();
    expect(inAnotherList(hide, [{ many: [back] }])).toBeNull();
    expect(inAnotherList(back, [])).toBeNull();
  });
});

describe("applyInFavorites", () => {
  it("shows a bookmark whose star is still being saved", () => {
    const star = { id: "d", set: { favorite: true }, row: make("d") };
    const shown = applyInFavorites(list, { many: [star, { ...star, id: "a", row: make("a") }] });
    expect(ids(shown)).toEqual(["d", "a", "b", "c"]);
    expect(shown[0]!.favorite).toBe(true);
    // Taking a star off brings nothing in.
    expect(ids(applyInFavorites(list, { ...star, set: { favorite: false } }))).toEqual(ids(list));
  });
});

describe("applyBookmarkChange", () => {
  it("sets new values on one bookmark only", () => {
    const shown = applyBookmarkChange(list, { id: "b", set: { favorite: true } });
    expect(shown.map((b) => !!b.favorite)).toEqual([false, true, false]);
    expect(list[1]?.favorite).toBeUndefined();
  });

  it("hides a bookmark that leaves the list", () => {
    expect(ids(applyBookmarkChange(list, { id: "b", hide: true }))).toEqual(["a", "c"]);
  });

  it("puts a bookmark back where it was on Undo", () => {
    const hidden = applyBookmarkChange(list, { id: "b", hide: true });
    expect(ids(applyBookmarkChange(hidden, { put: make("b"), at: 1 }))).toEqual(["a", "b", "c"]);
  });

  it("never shows a bookmark twice once the server already has it back", () => {
    expect(ids(applyBookmarkChange(list, { put: make("b"), at: 0 }))).toEqual(["a", "b", "c"]);
  });

  it("keeps a put-back position inside the list", () => {
    expect(ids(applyBookmarkChange([make("a")], { put: make("z"), at: 9 }))).toEqual(["a", "z"]);
  });
});
