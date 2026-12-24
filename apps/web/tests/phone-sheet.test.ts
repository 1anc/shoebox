import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@shoebox/db";
import { applySheet, guessesFor, noteForRepeat } from "../lib/phone/sheet";

type Row = Record<string, unknown>;

/**
 * A stand-in database: tables of rows, with just the calls applySheet makes
 * (select with eq/is filters, upsert, update). Records every write.
 */
function fakeDatabase(tables: Record<string, Row[]>) {
  const writes: { table: string; op: string; value: unknown }[] = [];
  const from = (table: string) => {
    const filters: [string, unknown][] = [];
    let patch: Row | null = null;
    const rows = () =>
      (tables[table] ?? []).filter((r) => filters.every(([k, v]) => (r[k] ?? null) === v));
    const chain = {
      select: () => chain,
      eq: (k: string, v: unknown) => (filters.push([k, v]), chain),
      is: (k: string, v: unknown) => (filters.push([k, v]), chain),
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      upsert: async (value: unknown) => {
        writes.push({ table, op: "upsert", value });
        return { error: null };
      },
      update: (p: Row) => ((patch = p), chain),
      then: (resolve: (v: unknown) => void) => {
        if (patch) {
          writes.push({ table, op: "update", value: patch });
          for (const r of rows()) Object.assign(r, patch);
        }
        resolve({ data: rows(), error: null });
      },
    };
    return chain;
  };
  return { db: { from } as unknown as SupabaseClient<Database>, writes, tables };
}

describe("the save sheet after 'Already saved' (spec 2.1, SAVE-4)", () => {
  const saved = () =>
    fakeDatabase({
      bookmarks: [{ id: "bm-1", note: "Old note", client_save_id: "first-save" }],
      bookmark_categories: [{ bookmark_id: "bm-1", category_id: "cat-old", deleted_at: null }],
      activity_events: [{ bookmark_id: "bm-1", event: "saved", client_save_id: "repeat-save" }],
    });

  it("finds the bookmark through the repeat save, and adds only new categories", async () => {
    const { db, writes } = saved();
    const result = await applySheet(db, "repeat-save", ["cat-old", "cat-new"], "", "18 Dec 2026");
    expect(result).toEqual({ ok: true, id: "bm-1" });
    const upsert = writes.find((w) => w.op === "upsert");
    expect(upsert?.value).toMatchObject([{ bookmark_id: "bm-1", category_id: "cat-new" }]);
  });

  it("adds the sheet's text under a dated line, keeping the earlier note", async () => {
    const { db, tables } = saved();
    await applySheet(db, "repeat-save", [], "Worth a second look", "18 Dec 2026");
    expect(tables.bookmarks![0]!.note).toBe(
      "Old note\n\nSaved again on 18 Dec 2026\nWorth a second look",
    );
    // Sent twice (a retry), the note doesn't grow.
    await applySheet(db, "repeat-save", [], "Worth a second look", "18 Dec 2026");
    expect(tables.bookmarks![0]!.note).toBe(
      "Old note\n\nSaved again on 18 Dec 2026\nWorth a second look",
    );
  });

  it("still waits for a save that hasn't arrived", async () => {
    const { db } = saved();
    const result = await applySheet(db, "unknown-save", [], "x", "18 Dec 2026");
    expect(result).toMatchObject({ ok: false, status: 404 });
  });
});

describe("the dated note line", () => {
  it("is the date, then the text", () => {
    expect(noteForRepeat("", "Hi", "1 Jan 2027")).toBe("Saved again on 1 Jan 2027\nHi");
    expect(noteForRepeat("A", " ", "1 Jan 2027")).toBeNull();
  });
});

describe("the categories that fit a save (spec 2.1, Issue #137)", () => {
  /** One bookmark as the signed-in person sees it (null: not theirs, or gone), and the guesses. */
  const database = (bookmark: Row | null, guesses: string[] | null) =>
    ({
      ...fakeDatabase({ bookmarks: bookmark ? [{ id: "bm-1", ...bookmark }] : [] }).db,
      rpc: async () => ({ data: guesses, error: guesses ? null : { message: "timeout" } }),
    }) as unknown as SupabaseClient<Database>;
  const page = { url: "https://loaf.example/", processing_state: "pending" };

  it("says whether the page has been read yet", async () => {
    const answer = (settled: boolean) => ({ categories: ["bread"], settled });
    expect(await guessesFor(database(page, ["bread"]), "bm-1")).toEqual(answer(false));
    for (const processing_state of ["done", "needs_details"]) {
      const read = { ...page, processing_state };
      expect(await guessesFor(database(read, ["bread"]), "bm-1")).toEqual(answer(true));
    }
    // A text note has no page to wait for.
    expect(await guessesFor(database({ ...page, url: "" }, ["bread"]), "bm-1")).toEqual(
      answer(true),
    );
  });

  it("gives none for a bookmark that isn't theirs, and says when it failed", async () => {
    expect(await guessesFor(database(null, ["bread"]), "bm-1")).toEqual({
      categories: [],
      settled: true,
    });
    expect(await guessesFor(database(page, null), "bm-1")).toBeNull();
  });
});
