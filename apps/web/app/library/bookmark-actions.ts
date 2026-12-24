"use server";

import { revalidatePath } from "next/cache";
import { createSupabase } from "@/lib/supabase/server";
import { testChanges, testServerMood } from "./test-library";

type Done = { ok: true } | { ok: false; error: string };

/**
 * Without Supabase, changes can't be stored. The browser tests (which set
 * SHOEBOX_TEST_LIBRARY) keep them in memory, one set per test (testChanges), so the
 * screens around them can be tested; anywhere else this says why nothing happened.
 */
async function testChange(
  id: string,
  change: { favorite?: boolean; archived?: boolean; trashed?: boolean; gone?: boolean },
): Promise<Done> {
  if (process.env.SHOEBOX_TEST_LIBRARY !== "1")
    return { ok: false, error: "Bookmarks aren't set up on this copy of Shoebox yet." };
  if ((await testServerMood()).fail)
    return { ok: false, error: "Couldn't save that change. Try again." };
  const changes = await testChanges();
  const trashedAt = change.trashed ? { trashedAt: new Date().toISOString() } : {};
  changes.set(id, { ...changes.get(id), ...change, ...trashedAt });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Stars or unstars a bookmark (spec 4.5: Favorites). */
export async function setFavorite(id: string, favorite: boolean): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return testChange(id, { favorite });
  const { error } = await supabase.from("bookmarks").update({ is_favorite: favorite }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't change the star. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Archives a bookmark, or brings it back to the main list (spec 4.5).
 * Archived bookmarks keep their categories and stay in Archive and its search.
 */
export async function setArchived(id: string, archived: boolean): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return testChange(id, { archived });
  const { error } = await supabase
    .from("bookmarks")
    .update({ status: archived ? "archived" : "active" })
    .eq("id", id);
  if (error)
    return { ok: false, error: `Couldn't ${archived ? "archive" : "unarchive"} it. Try again.` };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Moves a bookmark to Trash (spec 4.5). Nothing is removed: its categories,
 * note and tags stay, so Undo or Restore brings it back exactly as it was.
 */
export async function trashBookmark(id: string): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return testChange(id, { trashed: true });
  const { error } = await supabase
    .from("bookmarks")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .is("deleted_at", null);
  if (error) return { ok: false, error: "Couldn't move it to Trash. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Brings a bookmark back from Trash (spec 4.5), with everything it had. */
export async function restoreBookmark(id: string): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return testChange(id, { trashed: false });
  const { error } = await supabase.from("bookmarks").update({ deleted_at: null }).eq("id", id);
  if (error) {
    // The same link was saved again while this one was in Trash (SAVE-4).
    if (error.code === "23505")
      return {
        ok: false,
        error: "This link is already in your library again, so it stays in Trash.",
      };
    return { ok: false, error: "Couldn't bring it back. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
