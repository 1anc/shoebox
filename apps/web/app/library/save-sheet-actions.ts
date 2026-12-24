"use server";

import { revalidatePath } from "next/cache";
import { createSupabase } from "@/lib/supabase/server";

/** A category suggestion as the save sheet shows it (spec 2.1, 4.4). */
export type SheetSuggestion = {
  id: string;
  /** An existing category, or null for a new one. */
  categoryId: string | null;
  newName: string | null;
  newParentId: string | null;
};

/** What the save sheet shows about a bookmark it just saved. */
export type SheetState = {
  title: string | null;
  siteName: string | null;
  note: string;
  categoryIds: string[];
  suggestions: SheetSuggestion[];
  /** Details or suggestions are still being worked out, so look again soon. */
  waiting: boolean;
};

const TEST = () => process.env.SHOEBOX_TEST_LIBRARY === "1";

/** Made-up state for the browser tests, which have no database. */
const testSheet: SheetState = {
  title: "How to keep a levain alive through the winter",
  siteName: "breadblog.example",
  note: "",
  categoryIds: [],
  suggestions: [
    { id: "s1", categoryId: "food", newName: null, newParentId: null },
    { id: "s2", categoryId: null, newName: "Sourdough", newParentId: "bread" },
  ],
  waiting: false,
};

/**
 * The save sheet asks this every second after Save (spec 2.1): the bookmark's
 * title once its details arrive, its categories, and the AI's pending
 * category suggestions, which the background job adds a few seconds after
 * the details (spec 4.4). Runs as the owner, so Row Level Security applies.
 */
export async function loadSaveSheet(bookmarkId: string): Promise<SheetState | null> {
  const supabase = await createSupabase();
  if (!supabase) {
    if (!TEST()) return null;
    // A bookmark from the test library (a link saved again) shows its own categories.
    const { changedTestLibrary } = await import("./test-library");
    const there = (await changedTestLibrary()).find((b) => b.id === bookmarkId);
    if (!there) return testSheet;
    return {
      ...testSheet,
      categoryIds: there.categories.flatMap((c) => (c.id ? [c.id] : [])),
      note: there.note ?? "",
    };
  }
  const [bookmark, links, suggestions, jobs] = await Promise.all([
    supabase.from("bookmarks").select("title, site_name, note").eq("id", bookmarkId).maybeSingle(),
    supabase
      .from("bookmark_categories")
      .select("category_id")
      .eq("bookmark_id", bookmarkId)
      .is("deleted_at", null),
    supabase
      .from("ai_suggestions")
      .select("id, target_category_id, proposed_name, proposed_parent_id")
      .eq("bookmark_id", bookmarkId)
      .eq("kind", "category")
      .eq("status", "pending")
      .order("confidence", { ascending: false }),
    supabase
      .from("jobs")
      .select("id")
      .eq("bookmark_id", bookmarkId)
      .in("type", ["fetch_details", "suggest_categories"])
      .in("status", ["queued", "running"])
      .limit(1),
  ]);
  if (bookmark.error || links.error || suggestions.error || jobs.error || !bookmark.data) {
    return null;
  }
  return {
    title: bookmark.data.title,
    siteName: bookmark.data.site_name,
    note: bookmark.data.note ?? "",
    categoryIds: links.data.map((l) => l.category_id),
    suggestions: suggestions.data.map((s) => ({
      id: s.id,
      categoryId: s.target_category_id,
      newName: s.proposed_name,
      newParentId: s.proposed_parent_id,
    })),
    waiting: jobs.data.length > 0,
  };
}

/**
 * Sets the note typed on the save sheet (spec 2.1). `before` is the note the
 * sheet started from: if it was changed elsewhere since, both texts are kept
 * (spec 1, Issue #168), so typed text is never overwritten.
 */
export async function setNote(
  bookmarkId: string,
  note: string,
  before?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const failed = { ok: false as const, error: "Couldn't save the note. Try again." };
  const supabase = await createSupabase();
  if (!supabase) {
    if (!TEST()) return { ok: false, error: "Notes aren't set up on this copy yet." };
    const { testChanges, changedTestLibrary, testServerMood } = await import("./test-library");
    if ((await testServerMood()).fail) return failed;
    const changes = await testChanges();
    const there = (await changedTestLibrary()).find((b) => b.id === bookmarkId);
    const now = changes.get(bookmarkId)?.note ?? there?.note ?? "";
    changes.set(bookmarkId, { ...changes.get(bookmarkId), note: keepBoth(now, note, before) });
    revalidatePath("/", "layout");
    return { ok: true };
  }
  const now = await supabase.from("bookmarks").select("note").eq("id", bookmarkId).maybeSingle();
  if (now.error || !now.data) return failed;
  const { error } = await supabase
    .from("bookmarks")
    .update({ note: keepBoth(now.data.note ?? "", note, before) })
    .eq("id", bookmarkId);
  if (error) return failed;
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The new note, or both texts when the stored one isn't what was edited. */
function keepBoth(stored: string, note: string, before: string | undefined): string {
  const text = note.trim() ? note : "";
  if (before === undefined || stored === before || text.includes(stored)) return text;
  // Deleted here but changed elsewhere, or an older version of what's there.
  return stored.includes(text) ? stored : joinNotes(stored, text);
}

/**
 * What was picked or typed on the "+ New" box before its save answered (spec
 * 1b, NAV-3): the categories are added and the note is added after the
 * bookmark's own, so a link that was already saved keeps everything it had
 * (product rule 2). Nothing is taken away or replaced.
 */
export async function addToBookmark(
  bookmarkId: string,
  categoryIds: string[],
  note: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const failed = { ok: false as const, error: "Couldn't add your categories and note. Try again." };
  const supabase = await createSupabase();
  if (!supabase) {
    if (!TEST()) return failed;
    const { testChanges, changedTestLibrary, testMadeCategories, testServerMood } =
      await import("./test-library");
    const { testCategories } = await import("./load");
    if ((await testServerMood()).fail) return failed;
    const changes = await testChanges();
    const there = (await changedTestLibrary()).find((b) => b.id === bookmarkId);
    const all = [...testCategories, ...(await testMadeCategories())];
    const have = changes.get(bookmarkId)?.categories ?? there?.categories ?? [];
    const added = categoryIds.flatMap((id) => {
      const c = all.find((x) => x.id === id);
      return c && !have.some((h) => h.id === id) ? [{ id: c.id, name: c.name, icon: c.icon }] : [];
    });
    const before = changes.get(bookmarkId)?.note ?? there?.note ?? "";
    changes.set(bookmarkId, {
      ...changes.get(bookmarkId),
      categories: [...have, ...added],
      ...(note.trim() ? { note: joinNotes(before, note) } : {}),
    });
    revalidatePath("/", "layout");
    return { ok: true };
  }
  const { addCategories } = await import("@/lib/phone/sheet");
  if (!(await addCategories(supabase, bookmarkId, categoryIds))) return failed;
  if (note.trim()) {
    const now = await supabase.from("bookmarks").select("note").eq("id", bookmarkId).maybeSingle();
    if (now.error || !now.data) return failed;
    const { error } = await supabase
      .from("bookmarks")
      .update({ note: joinNotes(now.data.note ?? "", note) })
      .eq("id", bookmarkId);
    if (error) return failed;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * A note with more added after it, a blank line between (never replaced). Text
 * that is already a part of it isn't added again: a change that was cut off
 * may have been made before the owner saves it once more (Issue #168).
 */
function joinNotes(before: string, more: string): string {
  const text = more.trim();
  if (!before.trim()) return text;
  if (`\n\n${before.trim()}\n\n`.includes(`\n\n${text}\n\n`)) return before;
  return `${before.trimEnd()}\n\n${text}`;
}
