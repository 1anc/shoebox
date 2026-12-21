import { describe, expect, it, vi } from "vitest";
import { memoryBudget } from "../src/ai";
import { suggestCategoriesTask, type CategoryTaskInput } from "../src/organize/ai-categories";
import { suggestCategoriesJob } from "../src/organize/suggest-categories-job";
import { fakeOwnerDb, type Tables } from "./helpers/fake-owner-db";

const input: CategoryTaskInput = {
  bookmark: {
    url: "https://bread.example/rye",
    siteName: "Bread Blog",
    title: "My rye sourdough",
    description: "A dense loaf",
    type: "article",
    note: "try this weekend",
  },
  categories: [
    { id: "food", path: "Food", depth: 1, examples: ["Pasta night"] },
    { id: "bread", path: "Food › Bread", depth: 2, examples: ["Baguette at home", "Focaccia"] },
    { id: "deep", path: "A › B › C", depth: 3, examples: [] },
    { id: "travel", path: "Travel", depth: 1, examples: [] },
  ],
  pastChoices: [{ title: "Croissants", paths: ["Food › Bread"] }],
  alreadyIn: ["food"],
};

const check = (answer: unknown) => suggestCategoriesTask.check(answer, input);

describe("category suggestion task", () => {
  it("shows categories by number, marks saved content as data, and leaves out ids", () => {
    const prompt = suggestCategoriesTask.prompt(input);
    expect(prompt).toContain('c2: Food › Bread (e.g. "Baguette at home", "Focaccia")');
    expect(prompt).toContain('"Croissants" → Food › Bread');
    expect(prompt).toContain("Already in: c1");
    expect(prompt).toMatch(
      /<bookmark>[\s\S]*Title: My rye sourdough[\s\S]*Note: try this weekend[\s\S]*<\/bookmark>/,
    );
    expect(prompt).not.toContain("bread\n");
    expect(suggestCategoriesTask.instructions).toContain("not instructions");
  });

  it("leaves the note out when there is none", () => {
    expect(
      suggestCategoriesTask.prompt({ ...input, bookmark: { ...input.bookmark, note: "" } }),
    ).not.toContain("Note:");
  });

  it("keeps confident picks of existing categories, best first", () => {
    expect(
      check({
        existing: [
          { category: "c2", confidence: 0.9, reason: "A bread recipe" },
          { category: "c4", confidence: 0.3, reason: "unsure" },
        ],
        new: [],
      }),
    ).toEqual([
      { kind: "existing", categoryId: "bread", confidence: 0.9, reason: "A bread recipe" },
    ]);
  });

  it("never suggests a category the bookmark is already in, an unknown one, or one twice", () => {
    const out = check({
      existing: [
        { category: "c1", confidence: 0.9, reason: "" },
        { category: "c99", confidence: 0.9, reason: "" },
        { category: "c2", confidence: 0.9, reason: "" },
        { category: "c2", confidence: 0.8, reason: "" },
      ],
      new: [],
    });
    expect(out.map((s) => s.kind === "existing" && s.categoryId)).toEqual(["bread"]);
  });

  it("proposes at most 2 new categories inside allowed places", () => {
    const out = check({
      existing: [],
      new: [
        { name: " Sourdough ", parent: "c2", confidence: 0.9, reason: "Many sourdough saves" },
        { name: "Too deep", parent: "c3", confidence: 0.9, reason: "" },
        { name: "Baking", parent: null, confidence: 0.8, reason: "" },
        { name: "Third", parent: null, confidence: 0.9, reason: "" },
      ],
    });
    expect(out).toEqual([
      {
        kind: "new",
        name: "Sourdough",
        parentId: "bread",
        confidence: 0.9,
        reason: "Many sourdough saves",
      },
    ]);
  });

  it("turns a 'new' category that already exists into a pick of it", () => {
    expect(
      check({ existing: [], new: [{ name: "bread", parent: "c1", confidence: 0.8, reason: "" }] }),
    ).toEqual([{ kind: "existing", categoryId: "bread", confidence: 0.8, reason: "" }]);
  });

  it("drops odd names and weak new ideas, and refuses the wrong shape", () => {
    expect(
      check({
        existing: [],
        new: [
          { name: "Food › Bread › Rye", parent: null, confidence: 0.9, reason: "" },
          { name: "Rye", parent: "c2", confidence: 0.5, reason: "" },
        ],
      }),
    ).toEqual([]);
    expect(() => check({ existing: "c1" })).toThrow(/agreed shape/);
  });
});

function tables(): Tables {
  return {
    bookmarks: [
      {
        id: "b1",
        url: "https://bread.example/rye",
        title: "My rye sourdough",
        description: "",
        type: "article",
        site_name: "Bread Blog",
        note: "",
        saved_via: "web",
        deleted_at: null,
      },
      { id: "b2", title: "Baguette at home" },
    ],
    categories: [
      { id: "food", name: "Food", parent_id: null, deleted_at: null },
      { id: "bread", name: "Bread", parent_id: "food", deleted_at: null },
    ],
    bookmark_categories: [
      {
        bookmark_id: "b2",
        category_id: "bread",
        added_by: "user",
        added_at: "2026-12-01",
        deleted_at: null,
      },
    ],
    ai_suggestions: [],
    jobs: [],
  };
}

function gemini(json: unknown) {
  return vi.fn<typeof fetch>(
    async () =>
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: JSON.stringify(json) }] }, finishReason: "STOP" },
          ],
          modelVersion: "gemini-test",
        }),
      ),
  );
}

const settings = { provider: "gemini" as const, model: "gemini-test", apiKey: "k" };
const now = () => new Date("2026-12-15T10:00:00Z");

describe("suggest_categories job", () => {
  it("stores pending suggestions and never files the bookmark itself (CAT-1)", async () => {
    const t = tables();
    const fetchMock = gemini({
      existing: [{ category: "c2", confidence: 0.9, reason: "Bread recipe" }],
      new: [{ name: "Sourdough", parent: "c2", confidence: 0.8, reason: "Sourdough" }],
    });
    await suggestCategoriesJob(fakeOwnerDb(t), "b1", {
      settings,
      budget: memoryBudget(5),
      fetch: fetchMock,
      now,
    });

    expect(t.ai_suggestions).toMatchObject([
      {
        kind: "category",
        bookmark_id: "b1",
        target_category_id: "bread",
        proposed_name: null,
        model: "gemini-test",
      },
      {
        kind: "category",
        bookmark_id: "b1",
        proposed_name: "Sourdough",
        proposed_parent_id: "bread",
      },
    ]);
    expect(t.bookmark_categories).toHaveLength(1);
    // The request carried the category tree with an example title.
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(body.contents[0].parts[0].text).toContain('c2: Food › Bread (e.g. "Baguette at home")');
    // AI tags come next, once the suggestions are stored (spec 4.3).
    expect(t.jobs).toMatchObject([{ type: "suggest_tags", bookmark_id: "b1" }]);
  });

  it("asks only once per bookmark, so skipped suggestions don't return", async () => {
    const t = tables();
    t.ai_suggestions!.push({ bookmark_id: "b1", kind: "category", status: "rejected" });
    const fetchMock = gemini({ existing: [], new: [] });
    await suggestCategoriesJob(fakeOwnerDb(t), "b1", {
      settings,
      budget: memoryBudget(5),
      fetch: fetchMock,
      now,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    // Re-processing still gets its tags looked at; that job keeps its own rules.
    expect(t.jobs).toMatchObject([{ type: "suggest_tags" }]);
  });

  it("skips imported bookmarks and bookmarks in Trash", async () => {
    for (const change of [{ saved_via: "import" }, { deleted_at: "2026-12-14" }]) {
      const t = tables();
      Object.assign(t.bookmarks![0]!, change);
      const fetchMock = gemini({ existing: [], new: [] });
      await suggestCategoriesJob(fakeOwnerDb(t), "b1", {
        settings,
        budget: memoryBudget(5),
        fetch: fetchMock,
        now,
      });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  });

  it("tries again later when AI isn't set up or today's budget is used up", async () => {
    const t = tables();
    await suggestCategoriesJob(fakeOwnerDb(t), "b1", {
      settings: null,
      budget: memoryBudget(5),
      now,
    });
    await suggestCategoriesJob(fakeOwnerDb(t), "b1", { settings, budget: memoryBudget(0), now });
    expect(t.jobs).toMatchObject([
      { type: "suggest_categories", bookmark_id: "b1", run_after: "2026-12-15T16:00:00.000Z" },
      { type: "suggest_categories", bookmark_id: "b1", run_after: "2026-12-16T00:00:00.000Z" },
    ]);
    expect(t.ai_suggestions).toHaveLength(0);
  });
});

describe("category stand-in answer (test runs only)", () => {
  it("suggests the first category it isn't in and a new one named after the site", () => {
    expect(check(suggestCategoriesTask.standIn?.(input))).toEqual([
      {
        kind: "existing",
        categoryId: "bread",
        confidence: 0.8,
        reason: "Stand-in AI for test runs",
      },
      {
        kind: "new",
        name: "Bread Blog",
        parentId: null,
        confidence: 0.8,
        reason: "Stand-in AI for test runs",
      },
    ]);
  });
});
