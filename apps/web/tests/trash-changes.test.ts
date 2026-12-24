import { describe, expect, it } from "vitest";
import { applyTrashChange } from "@/app/library/trash-changes";

// The Trash count and rows shown while the server confirms (Issue 164).
const now = { count: 3, gone: [] };

describe("applyTrashChange", () => {
  it("counts what goes in and what comes out", () => {
    expect(applyTrashChange(now, { by: 2 })).toEqual({ count: 5, gone: [] });
    expect(applyTrashChange(now, { by: -1 })).toEqual({ count: 2, gone: [] });
  });

  it("takes items that are deleted for good off the count and the screen", () => {
    const one = applyTrashChange(now, { gone: ["a"], items: 1 });
    expect(one).toEqual({ count: 2, gone: ["a"] });
    expect(applyTrashChange(one, { gone: ["b"], items: 1 })).toEqual({
      count: 1,
      gone: ["a", "b"],
    });
  });

  it("shows 0 for Empty Trash, also with more in Trash than the screen lists", () => {
    const empty = applyTrashChange({ count: 900, gone: [] }, { gone: ["a", "b"], items: 900 });
    expect(empty).toEqual({ count: 0, gone: ["a", "b"] });
    expect(applyTrashChange(empty, { by: 1 }).count).toBe(1);
  });

  it("never goes below 0", () => {
    expect(applyTrashChange({ count: 0, gone: [] }, { by: -1 }).count).toBe(0);
  });
});
