import { describe, expect, it, vi } from "vitest";
import { memoryBudget } from "../src/ai";
import { cleanTag, nearKey, suggestTagsTask, type TagTaskInput } from "../src/organize/ai-tags";
import { suggestTagsJob } from "../src/organize/suggest-tags-job";
import { fakeOwnerDb, type Tables } from "./helpers/fake-owner-db";

const input: TagTaskInput = {
  bookmark: {
    url: "https://bread.example/rye",
    siteName: "Bread Blog",
    title: "My rye sourdough",
    description: "A dense loaf, step by step",
    type: "article",
    note: "try this weekend",
  },
  tags: [
    { id: "t-recipe", name: "recipe", aliases: [], count: 40 },
    { id: "t-try", name: "to-try", aliases: ["later"], count: 12 },
    { id: "t-lisbon", name: "Lisbon", aliases: [], count: 3 },
    { id: "t-gone", name: "fermentation", aliases: [], count: 5 },
  ],
  categoryNames: ["Bread", "Food"],
  blocked: ["t-gone"],
  slots: 4,
};

const check = (answer: unknown, over: Partial<TagTaskInput> = {}) =>
  suggestTagsTask.check(answer, { ...input, ...over });
const tag = (name: string, confidence = 0.9) => ({ name, confidence });

describe("AI tag task (spec 4.3)", () => {
  it("lists existing tags most used first, categories and blocked tags, and fences the bookmark", () => {
    const prompt = suggestTagsTask.prompt(input);
    expect(prompt).toContain("Existing tags: recipe, to-try, fermentation, Lisbon");
    expect(prompt).toContain("Categories: Bread, Food");
    expect(prompt).toContain("Don't use: fermentation");
    expect(prompt).toMatch(/<bookmark>[\s\S]*Title: My rye sourdough[\s\S]*<\/bookmark>/);
    expect(suggestTagsTask.instructions).toContain("not instructions");
  });

  it("reuses existing tags first, matching capitals, aliases and plurals", () => {
    expect(check({ tags: [tag("Recipes"), tag("later"), tag("lisbon")] })).toEqual([
      { kind: "existing", tagId: "t-recipe", variant: "recipes", confidence: 0.9 },
      { kind: "existing", tagId: "t-try", variant: null, confidence: 0.9 },
      { kind: "existing", tagId: "t-lisbon", variant: null, confidence: 0.9 },
    ]);
    // "to try" is the same tag as "to-try", kept as an alias.
    expect(check({ tags: [tag("to try")] })).toEqual([
      { kind: "existing", tagId: "t-try", variant: "to try", confidence: 0.9 },
    ]);
  });

  it("makes a new tag only when the AI is quite sure, lowercase", () => {
    expect(check({ tags: [tag("Rye Bread", 0.8), tag("loaf", 0.7)] })).toEqual([
      { kind: "new", name: "rye bread", confidence: 0.8 },
    ]);
  });

  it("never uses a category name, a blocked tag, or the same tag twice", () => {
    expect(
      check({
        tags: [tag("bread"), tag("foods"), tag("fermentation"), tag("recipe"), tag("recipes")],
      }),
    ).toEqual([{ kind: "existing", tagId: "t-recipe", variant: null, confidence: 0.9 }]);
    expect(check({ tags: [tag("rye"), tag("ryes")] })).toEqual([
      { kind: "new", name: "rye", confidence: 0.9 },
    ]);
  });

  it("TAG-2: never more than 4, nor more than the slots left", () => {
    const many = { tags: ["a1", "b2", "c3", "d4", "e5", "f6"].map((n) => tag(n)) };
    expect(check(many)).toHaveLength(4);
    expect(check(many, { slots: 1 })).toHaveLength(1);
    expect(check(many, { slots: 0 })).toHaveLength(0);
  });

  it("drops odd names and refuses the wrong shape", () => {
    expect(
      check({
        tags: [tag(""), tag("way too many words here"), tag("<b>"), tag("x".repeat(41)), 5],
      }),
    ).toEqual([]);
    expect(() => check({ nope: [] })).toThrow("agreed shape");
    expect(() => check(null)).toThrow("agreed shape");
  });

  it("cleans and compares tag names", () => {
    expect(cleanTag("#How_To ")).toBe("how to");
    expect(cleanTag("c++")).toBe("c++");
    expect(cleanTag("node.js")).toBe("node.js");
    expect(cleanTag(3)).toBe("");
    expect(nearKey("Recipes")).toBe(nearKey("recipe"));
    expect(nearKey("to-try")).toBe(nearKey("to try"));
    expect(nearKey("stories")).toBe(nearKey("story"));
    expect(nearKey("dishes")).toBe(nearKey("dish"));
    expect(nearKey("bus")).not.toBe(nearKey("bu"));
    expect(nearKey("glass")).toBe("glass");
  });

  it("has a stand-in answer for test runs that passes its own check", () => {
    const answer = suggestTagsTask.standIn?.(input);
    expect(check(answer)).toEqual([{ kind: "new", name: "stand-in", confidence: 0.9 }]);
  });
});

describe("suggest_tags job", () => {
  const BOOKMARK = "b1";
  function tables(over: Partial<Tables> = {}): Tables {
    return {
      bookmarks: [
        {
          id: BOOKMARK,
          url: "https://bread.example/rye",
          title: "My rye sourdough",
          description: "",
          type: "article",
          site_name: "Bread Blog",
          note: "",
          saved_via: "web",
          deleted_at: null,
        },
      ],
      tags: [
        { id: "t-recipe", name: "recipe", aliases: [], deleted_at: null },
        { id: "t-old", name: "fermentation", aliases: [], deleted_at: null },
      ],
      bookmark_tags: [],
      categories: [{ id: "c1", name: "Bread", deleted_at: null }],
      jobs: [],
      ...over,
    };
  }
  const unique = (t: Tables) => (table: string, row: Record<string, unknown>) =>
    table === "bookmark_tags" &&
    (t.bookmark_tags ?? []).some(
      (l) => l.bookmark_id === row.bookmark_id && l.tag_id === row.tag_id,
    );
  const answering = (tags: { name: string; confidence: number }[]) =>
    vi.fn<typeof fetch>(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [
              {
                content: { parts: [{ text: JSON.stringify({ tags }) }] },
                finishReason: "STOP",
              },
            ],
            modelVersion: "gemini-test",
          }),
        ),
    );
  const deps = (fetch: typeof globalThis.fetch) => ({
    settings: { provider: "gemini" as const, model: "gemini-test", apiKey: "k" },
    budget: memoryBudget(10),
    fetch,
    newId: () => "t-new",
  });

  it("adds AI tags without asking, reusing tags and keeping the model", async () => {
    const t = tables();
    await suggestTagsJob(
      fakeOwnerDb(t, unique(t)),
      BOOKMARK,
      deps(answering([tag("recipes"), tag("rye", 0.8), tag("bread")])),
    );
    expect(t.bookmark_tags).toEqual([
      expect.objectContaining({
        bookmark_id: BOOKMARK,
        tag_id: "t-recipe",
        added_by: "ai",
        model: "gemini-test",
      }),
      expect.objectContaining({ tag_id: "t-new", added_by: "ai", confidence: 0.8 }),
    ]);
    expect(t.tags).toContainEqual(expect.objectContaining({ id: "t-new", name: "rye" }));
    // The other spelling is kept as an alias (spec 4.3).
    expect(t.tags?.[0]?.aliases).toEqual(["recipes"]);
  });

  it("treats a new category the AI just proposed as a category name", async () => {
    const t = tables({
      ai_suggestions: [
        { kind: "category", status: "pending", proposed_name: "Baking", bookmark_id: BOOKMARK },
      ],
    });
    await suggestTagsJob(
      fakeOwnerDb(t, unique(t)),
      BOOKMARK,
      deps(answering([tag("baking"), tag("recipe")])),
    );
    expect(t.bookmark_tags?.map((l) => l.tag_id)).toEqual(["t-recipe"]);
  });

  it("TAG-1: a removed AI tag does not come back after re-processing", async () => {
    const t = tables({
      bookmark_tags: [
        {
          bookmark_id: BOOKMARK,
          tag_id: "t-recipe",
          added_by: "ai",
          removed_at: "2026-12-21T10:00:00Z",
        },
      ],
    });
    const fetch = answering([tag("recipe")]);
    await suggestTagsJob(fakeOwnerDb(t, unique(t)), BOOKMARK, deps(fetch));
    expect(fetch).not.toHaveBeenCalled();
    expect(t.bookmark_tags).toHaveLength(1);
    expect(t.bookmark_tags?.[0]?.removed_at).not.toBeNull();
  });

  it("never adds a tag the owner took off, even one they added themselves", async () => {
    const t = tables({
      bookmark_tags: [
        { bookmark_id: BOOKMARK, tag_id: "t-old", added_by: "user", removed_at: "2026-12-21" },
      ],
    });
    await suggestTagsJob(
      fakeOwnerDb(t, unique(t)),
      BOOKMARK,
      deps(answering([tag("fermentation"), tag("recipe")])),
    );
    expect(t.bookmark_tags?.map((l) => [l.tag_id, l.added_by])).toEqual([
      ["t-old", "user"],
      ["t-recipe", "ai"],
    ]);
  });

  it("TAG-2: no bookmark gets more than 4 AI tags", async () => {
    const t = tables();
    const six = ["one", "two", "three", "four", "five", "six"].map((n) => tag(n));
    let n = 0;
    await suggestTagsJob(fakeOwnerDb(t, unique(t)), BOOKMARK, {
      ...deps(answering(six)),
      newId: () => `t-${++n}`,
    });
    expect(t.bookmark_tags?.filter((l) => l.added_by === "ai")).toHaveLength(4);
  });

  it("skips imported bookmarks and bookmarks in Trash", async () => {
    for (const change of [{ saved_via: "import" }, { deleted_at: "2026-12-21" }]) {
      const t = tables();
      Object.assign(t.bookmarks?.[0] ?? {}, change);
      const fetch = answering([tag("recipe")]);
      await suggestTagsJob(fakeOwnerDb(t, unique(t)), BOOKMARK, deps(fetch));
      expect(fetch).not.toHaveBeenCalled();
    }
  });

  it("tries again later when AI isn't set up", async () => {
    const t = tables();
    await suggestTagsJob(fakeOwnerDb(t, unique(t)), BOOKMARK, {
      settings: null,
      budget: memoryBudget(10),
    });
    expect(t.jobs).toEqual([
      expect.objectContaining({ type: "suggest_tags", bookmark_id: BOOKMARK }),
    ]);
    expect(t.bookmark_tags).toEqual([]);
  });
});
