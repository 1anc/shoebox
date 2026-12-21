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
  if (!supabase) return TEST() ? testSheet : null;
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

/** Sets the note typed on the save sheet (spec 2.1). */
export async function setNote(
  bookmarkId: string,
  note: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createSupabase();
  if (!supabase)
    return TEST() ? { ok: true } : { ok: false, error: "Notes aren't set up on this copy yet." };
  const { error } = await supabase
    .from("bookmarks")
    .update({ note: note.trim() ? note : "" })
    .eq("id", bookmarkId);
  if (error) return { ok: false, error: "Couldn't save the note. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}
