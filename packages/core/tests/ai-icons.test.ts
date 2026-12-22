import { describe, expect, it, vi } from "vitest";
import { memoryBudget } from "../src/ai";
import { suggestIconTask } from "../src/organize/ai-icons";
import { suggestIconJob } from "../src/organize/suggest-icon-job";
import { fakeOwnerDb, type Tables } from "./helpers/fake-owner-db";

const icons = [
  { name: "croissant", words: "croissant bread pastry" },
  { name: "plane", words: "plane travel flight" },
  { name: "folder", words: "folder" },
];
const input = { path: "Food › Bread", examples: ["Rye loaf"], icons };

describe("icon suggestion task", () => {
  it("offers only the picker's icons and shows the category", () => {
    const prompt = suggestIconTask.prompt(input);
    expect(prompt).toContain("Icons: croissant, plane, folder");
    expect(prompt).toContain("Category: Food › Bread");
    expect(prompt).toContain('Bookmarks in it: "Rye loaf"');
    expect(suggestIconTask.instructions).toContain("12 pixels");
  });

  it("accepts a picker icon and refuses anything else, such as an emoji", () => {
    expect(suggestIconTask.check({ icon: " Croissant ", reason: "Bread" }, input)).toEqual({
      icon: "croissant",
      reason: "Bread",
    });
    expect(() => suggestIconTask.check({ icon: "🥐", reason: "" }, input)).toThrow(/doesn't have/);
    expect(() => suggestIconTask.check({ icon: "wheat", reason: "" }, input)).toThrow(
      /doesn't have/,
    );
  });
});

function tables(icon = ""): Tables {
  return {
    categories: [
      { id: "food", name: "Food", parent_id: null, icon: "", deleted_at: null },
      { id: "bread", name: "Bread", parent_id: "food", icon, deleted_at: null },
    ],
    bookmark_categories: [{ bookmark_id: "b1", category_id: "bread", deleted_at: null }],
    bookmarks: [{ id: "b1", title: "Rye loaf" }],
    ai_suggestions: [
      { id: "old", kind: "icon", category_id: "bread", status: "pending", value: "folder" },
    ],
    jobs: [],
  };
}

const gemini = (json: unknown) =>
  vi.fn<typeof fetch>(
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
const settings = { provider: "gemini" as const, model: "gemini-test", apiKey: "k" };

describe("suggest_icon job", () => {
  it("stores one waiting suggestion, replacing an older one, and leaves the icon alone", async () => {
    const t = tables();
    const fetchMock = gemini({ icon: "croissant", reason: "Bread" });
    await suggestIconJob(
      fakeOwnerDb(t),
      { category_id: "bread", reason: "update" },
      { settings, budget: memoryBudget(5), fetch: fetchMock, icons },
    );
    expect(t.ai_suggestions).toMatchObject([
      { id: "old", status: "rejected" },
      {
        kind: "icon",
        category_id: "bread",
        value: "croissant",
        reason: "Bread",
        model: "gemini-test",
      },
    ]);
    expect(t.categories![1]!.icon).toBe("");
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]?.body));
    expect(body.contents[0].parts[0].text).toContain('Bookmarks in it: "Rye loaf"');
  });

  it("skips a new category that the owner already gave an icon", async () => {
    const fetchMock = gemini({ icon: "croissant", reason: "" });
    await suggestIconJob(
      fakeOwnerDb(tables("wheat")),
      { category_id: "bread", reason: "insert" },
      { settings, budget: memoryBudget(5), fetch: fetchMock, icons },
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("waits for later when AI isn't set up", async () => {
    const t = tables();
    await suggestIconJob(
      fakeOwnerDb(t),
      { category_id: "bread", reason: "insert" },
      {
        settings: null,
        budget: memoryBudget(5),
        icons,
        now: () => new Date("2026-12-15T10:00:00Z"),
      },
    );
    expect(t.jobs).toMatchObject([
      {
        type: "suggest_icon",
        payload: { category_id: "bread", reason: "insert" },
        run_after: "2026-12-15T16:00:00.000Z",
      },
    ]);
  });
});

describe("icon stand-in answer (test runs only)", () => {
  it("picks an icon matching the category's name, and passes the usual check", () => {
    const answer = suggestIconTask.standIn?.(input);
    expect(suggestIconTask.check(answer, input).icon).toBe("croissant");
  });

  it("falls back to the first icon when nothing matches", () => {
    const other = { ...input, path: "Misc › Zzz" };
    expect(suggestIconTask.check(suggestIconTask.standIn?.(other), other).icon).toBe("croissant");
  });
});
