import { describe, expect, it } from "vitest";
import { justSavedRow, withJustSaved } from "@/app/library/just-saved";
import type { LibraryBookmark } from "@/app/library/types";

const row = (id: string) => justSavedRow(`https://example.com/${id}`, id) as LibraryBookmark;

describe("just-saved rows (Issue #114)", () => {
  it("makes a row from what was typed, with no categories yet", () => {
    const r = justSavedRow("https://example.com/loaf and a note", "x");
    expect(r?.url).toBe("https://example.com/loaf");
    expect(r?.note).toBe("and a note");
    expect(r?.categories).toEqual([]);
    expect(justSavedRow("   ", "x")).toBeNull();
  });

  it("puts rows on top until the server's list has them", () => {
    const server = [row("a")];
    expect(withJustSaved(server, [row("b")], true).map((b) => b.id)).toEqual(["b", "a"]);
    expect(withJustSaved(server, [row("a")], true)).toBe(server);
  });

  it("leaves lists where a new bookmark doesn't belong alone", () => {
    const server = [row("a")];
    expect(withJustSaved(server, [row("b")], false)).toBe(server);
  });
});
