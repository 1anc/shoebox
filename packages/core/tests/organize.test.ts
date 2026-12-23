import { describe, expect, it } from "vitest";
import {
  buildTree,
  findCategories,
  flatten,
  hasExactName,
  moveTargets,
  nameProblem,
  pruneTree,
  sortTree,
  guessCategories,
  readHabits,
} from "../src/organize";

const cat = (
  id: string,
  name: string,
  parent_id: string | null = null,
  deleted_at: string | null = null,
) => ({
  id,
  name,
  parent_id,
  deleted_at,
});

// Food › Recipes › Bread, Food › Wine, travel, and Garden (in Trash).
const library = [
  cat("food", "Food"),
  cat("recipes", "Recipes", "food"),
  cat("bread", "Bread", "recipes"),
  cat("wine", "Wine", "food"),
  cat("travel", "travel"),
  cat("garden", "Garden", null, "2026-12-15T00:00:00Z"),
  cat("roses", "Roses", "garden"),
];

const ids = (nodes: ({ category: { id: string } } | null)[]) =>
  nodes.map((n) => (n ? n.category.id : "top"));

describe("the category tree (spec 4.1)", () => {
  it("is A to Z at every level, ignoring capitals, and leaves out Trash", () => {
    const tree = buildTree(library);
    expect(ids(tree)).toEqual(["food", "travel"]);
    expect(ids(tree[0]!.children)).toEqual(["recipes", "wine"]);
  });

  it("knows each category's depth and full path", () => {
    const bread = flatten(buildTree(library)).find((n) => n.category.id === "bread");
    expect(bread).toMatchObject({ depth: 3, path: "Food › Recipes › Bread" });
  });
});

describe("Move to… (spec 4.1)", () => {
  it("never offers the category itself, anything inside it, or a place deeper than 3 levels", () => {
    // Recipes holds Bread (2 levels), so it can go at the top or one level down.
    expect(ids(moveTargets("recipes", library))).toEqual(["top", "travel"]);
    // Food holds 3 levels: only the top, where it already is, so nowhere.
    expect(ids(moveTargets("food", library))).toEqual([]);
  });

  it("offers every place up to level 2 for a category with nothing inside", () => {
    expect(ids(moveTargets("travel", library))).toEqual(["food", "recipes", "wine"]);
    expect(ids(moveTargets("bread", library))).toEqual(["top", "food", "wine", "travel"]);
  });
});

describe("category names", () => {
  it("must not be empty or too long", () => {
    expect(nameProblem("  ", null, library)).toMatch(/name/);
    expect(nameProblem("x".repeat(101), null, library)).toMatch(/too long/);
  });

  it("must be unique among siblings, ignoring capitals and spaces", () => {
    expect(nameProblem(" TRAVEL ", null, library)).toMatch(/already/);
    expect(nameProblem("Travel", "food", library)).toBeNull();
    // Renaming a category to its own name is fine.
    expect(nameProblem("Travel", null, library, "travel")).toBeNull();
    // A name in Trash is free again.
    expect(nameProblem("Garden", null, library)).toBeNull();
  });
});

describe("the picker's search (SAVE-9)", () => {
  it("finds a category from part of its name, names starting with the text first", () => {
    const found = findCategories("re", library).map((n) => n.path);
    expect(found).toEqual(["Food › Recipes", "Food › Recipes › Bread"]);
  });

  it("matches every word anywhere in the path, and skips Trash", () => {
    expect(findCategories("food bread", library).map((n) => n.category.id)).toEqual(["bread"]);
    expect(findCategories("roses", library)).toEqual([]);
  });

  it("knows when the typed name already exists, so it doesn't offer to create it", () => {
    expect(hasExactName(" Wine ", library)).toBe(true);
    expect(hasExactName("Wines", library)).toBe(false);
  });
});

describe("the Categories page's sort (spec 4.1)", () => {
  it("re-orders every level, keeping A to Z for ties", () => {
    const uses: Record<string, number> = { food: 1, travel: 5, recipes: 2, wine: 2, bread: 0 };
    const sorted = sortTree(buildTree(library), (a, b) => (uses[b.id] ?? 0) - (uses[a.id] ?? 0));
    expect(ids(sorted)).toEqual(["travel", "food"]);
    // Recipes and Wine are tied, so they stay A to Z.
    expect(ids(sorted[1]!.children)).toEqual(["recipes", "wine"]);
  });
});

describe("pruneTree", () => {
  it("keeps the wanted categories and the parents above them", () => {
    const pruned = pruneTree(buildTree(library), (c) => c.id === "bread");
    expect(flatten(pruned).map((n) => n.category.id)).toEqual(["food", "recipes", "bread"]);
  });

  it("drops a branch with nothing wanted in it", () => {
    expect(pruneTree(buildTree(library), () => false)).toEqual([]);
  });
});

describe("guesses for a page (spec 2.1, Issue #137)", () => {
  const ids = ["big1", "big2", "big3", "big4", "bread", "rye", "oven", "soup", "news", "trip"];
  const habits = {
    recent: ["news", "trip", "bread", "big1"],
    biggest: ["big1", "big2", "big3", "big4"],
    sites: { "loaf.example": ["bread", "rye", "oven", "soup"], "r/homelab": ["big4"] },
  };

  it("offers the site's own categories, then recent ones, then the biggest, never twice", () => {
    expect(guessCategories("https://www.loaf.example/levain", habits, ids)).toEqual([
      "bread",
      "rye",
      "oven",
      "news",
      "trip",
      "big1",
    ]);
  });

  it("tells subreddits apart", () => {
    const first = (link: string) => guessCategories(link, habits, ids)[0];
    expect(first("https://www.reddit.com/r/homelab/comments/1abc23/x/")).toBe("big4");
    expect(first("https://www.reddit.com/r/bread/comments/1abc23/x/")).toBe("news");
  });

  it("uses recent and biggest for a new site and for a note", () => {
    const usual = ["news", "trip", "bread", "big1", "big2", "big3"];
    expect(guessCategories("https://new.example/a", habits, ids)).toEqual(usual);
    expect(guessCategories("", habits, ids)).toEqual(usual);
  });

  it("never offers a category that is gone, and falls back to the biggest", () => {
    const left = ids.filter((id) => id !== "bread" && id !== "news");
    const guesses = guessCategories("https://loaf.example/a", habits, left);
    expect(guesses.slice(0, 3)).toEqual(["rye", "oven", "soup"]);
    expect(guesses).not.toContain("news");
    expect(guessCategories("https://loaf.example/a", null, ids)).toEqual(ids.slice(0, 6));
  });

  it("refuses a broken copy", () => {
    expect(readHabits(habits)).toEqual(habits);
    expect(readHabits(null)).toBeNull();
    expect(readHabits({ recent: [], biggest: [] })).toBeNull();
  });
});
