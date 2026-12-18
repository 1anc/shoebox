import { describe, expect, it } from "vitest";
import { ICON_GROUPS, ICONS } from "../src/shoebox/icon-catalog";
import { findIcons, iconByName } from "../src/shoebox/icon-search";

describe("category icons (spec 4.2)", () => {
  it("are Lucide names only: lowercase words joined by hyphens, no emoji", () => {
    for (const i of ICONS) expect(i.name).toMatch(/^[a-z0-9-]{1,64}$/);
  });

  it("each sit in one of the groups, Popular first, with no repeats", () => {
    expect(ICON_GROUPS[0]).toBe("Popular");
    expect(new Set(ICONS.map((i) => i.name)).size).toBe(ICONS.length);
    for (const i of ICONS) expect(ICON_GROUPS[i.group]).toBeDefined();
  });

  it("are found by name, by Lucide's tags and by our own words", () => {
    expect(findIcons("croiss").map((i) => i.name)).toContain("croissant");
    expect(findIcons("pastry").map((i) => i.name)).toContain("croissant");
    expect(findIcons("bread").map((i) => i.name)).toContain("croissant");
    expect(findIcons("travel").map((i) => i.name)).toContain("plane");
    expect(findIcons("zzzz")).toEqual([]);
  });

  it("fall back to the folder for an empty or unknown name", () => {
    expect(iconByName("")).toBe(iconByName("not-an-icon"));
    expect(iconByName("croissant")).not.toBe(iconByName(""));
  });
});
