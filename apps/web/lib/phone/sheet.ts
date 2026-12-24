import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@shoebox/db";
import { mergeNote } from "@shoebox/core/capture";
import { nameProblem } from "@shoebox/core/organize";
import { readHabits, type CategoryHabits, type GuessAnswer } from "@shoebox/core/organize/guesses";
import { repeatSaveBookmark } from "@/lib/rediscover/activity";

/**
 * The phone's save sheet (spec 2.1): the categories it offers, "+ Create",
 * and what the owner picked on it. The phone keeps a copy of the category list,
 * so searching on the sheet is instant, even offline.
 */

type Db = SupabaseClient<Database>;

/** How many of the biggest categories go along, for app versions from before the guesses. */
export const SUGGESTIONS = 6;

export type PhoneCategory = { id: string; name: string; parent_id: string | null; icon: string };

/**
 * Every category, the biggest first in `suggested`, and the habits the phone
 * and the Vivaldi popup guess from by themselves (spec 2.1, Issue #137).
 * Without the habits they still have the list; they only guess less.
 */
export async function phoneCategories(supabase: Db): Promise<{
  categories: PhoneCategory[];
  suggested: string[];
  habits: CategoryHabits | null;
} | null> {
  const [cats, counts, habits] = await Promise.all([
    supabase.from("categories").select("id, name, parent_id, icon").is("deleted_at", null),
    supabase.rpc("category_counts"),
    supabase.rpc("category_habits"),
  ]);
  if (cats.error || counts.error) return null;
  const n = new Map(counts.data.map((c) => [c.category_id, c.bookmarks]));
  const suggested = [...cats.data]
    .sort((x, y) => (n.get(y.id) ?? 0) - (n.get(x.id) ?? 0))
    .slice(0, SUGGESTIONS)
    .map((c) => c.id);
  return { categories: cats.data, suggested, habits: readHabits(habits.data) };
}

/**
 * The categories that fit a saved bookmark (the database's category_guesses(),
 * as for the web app's picker), and whether Shoebox has read its page yet.
 * Null when they couldn't be worked out. Someone else's bookmark, or one
 * that's gone, gives none.
 */
export async function guessesFor(supabase: Db, bookmarkId: string): Promise<GuessAnswer | null> {
  // First, so "settled" is never said about guesses made before the page was read.
  const bookmark = await supabase
    .from("bookmarks")
    .select("url, processing_state")
    .eq("id", bookmarkId)
    .maybeSingle();
  if (bookmark.error) return null;
  if (!bookmark.data) return { categories: [], settled: true };
  const guesses = await supabase.rpc("category_guesses", { bookmark: bookmarkId });
  if (guesses.error) return null;
  return {
    categories: guesses.data,
    settled: !bookmark.data.url || bookmark.data.processing_state !== "pending",
  };
}

/** "+ Create" on the sheet: same rules as everywhere else (3 levels, unique among siblings). */
export async function createPhoneCategory(
  supabase: Db,
  name: string,
  parentId: string | null,
): Promise<{ id: string } | { error: string }> {
  const siblings = await supabase
    .from("categories")
    .select("id, name, parent_id")
    .is("deleted_at", null);
  const problem = nameProblem(name, parentId, siblings.data ?? []);
  if (problem) return { error: problem };
  const { data, error } = await supabase
    .from("categories")
    .insert({ name: name.trim(), parent_id: parentId })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505")
      return { error: `There's already a category called “${name.trim()}” here.` };
    if (error.code === "23514") return { error: "Categories can be at most 3 levels deep." };
    return { error: "Couldn't create the category. Try again." };
  }
  return { id: data.id };
}

/** "What caught your eye?" becomes the first part of the note (SAVE-5); the rest stays below it. */
export function noteWithSheet(existing: string, added: string): string | null {
  const add = added.trim();
  if (!add) return null;
  const old = existing.trim();
  if (old === add || old.startsWith(`${add}\n`)) return null;
  return old ? `${add}\n\n${old}` : add;
}

/**
 * After "Already saved" (spec 2.1): the sheet's text goes below the earlier
 * note, under a dated line, so nothing written before is overwritten.
 * `savedOn` is the date as the phone shows it, in the phone's own time.
 */
export function noteForRepeat(existing: string, added: string, savedOn: string): string | null {
  const add = added.trim();
  if (!add) return null;
  return mergeNote(existing, `Saved again on ${savedOn.trim() || "a later day"}\n${add}`);
}

/**
 * Adds the picked categories to a bookmark, never taking any away (spec 2.1:
 * a re-save never removes categories). Adding the same ones twice changes
 * nothing. Used by the phone's save sheet and the Vivaldi popup.
 */
export async function addCategories(
  supabase: Db,
  bookmarkId: string,
  categoryIds: string[],
): Promise<boolean> {
  if (!categoryIds.length) return true;
  const now = await supabase
    .from("bookmark_categories")
    .select("category_id")
    .eq("bookmark_id", bookmarkId)
    .is("deleted_at", null);
  if (now.error) return false;
  const have = new Set(now.data.map((l) => l.category_id));
  const added = categoryIds.filter((c) => !have.has(c));
  if (!added.length) return true;
  const put = await supabase.from("bookmark_categories").upsert(
    added.map((category_id) => ({
      bookmark_id: bookmarkId,
      category_id,
      added_by: "user" as const,
      added_at: new Date().toISOString(),
      deleted_at: null,
    })),
    { onConflict: "bookmark_id,category_id" },
  );
  return !put.error;
}

/** The categories a bookmark is in now, for "Already saved" (SAVE-4: they start ticked). */
export async function categoriesOf(supabase: Db, bookmarkId: string): Promise<string[]> {
  const { data } = await supabase
    .from("bookmark_categories")
    .select("category_id")
    .eq("bookmark_id", bookmarkId)
    .is("deleted_at", null);
  return (data ?? []).map((l) => l.category_id);
}

/** The bookmark a save from the phone belongs to: its own, or the one it saved again. */
async function bookmarkOfSave(
  supabase: Db,
  clientSaveId: string,
): Promise<{ id: string; note: string; repeat: boolean } | null | "error"> {
  const own = await supabase
    .from("bookmarks")
    .select("id, note")
    .eq("client_save_id", clientSaveId)
    .maybeSingle();
  if (own.error) return "error";
  if (own.data) return { id: own.data.id, note: own.data.note ?? "", repeat: false };
  try {
    const id = await repeatSaveBookmark(supabase, clientSaveId);
    if (!id) return null;
    const saved = await supabase.from("bookmarks").select("id, note").eq("id", id).maybeSingle();
    if (saved.error) return "error";
    return saved.data ? { id, note: saved.data.note ?? "", repeat: true } : null;
  } catch {
    return "error";
  }
}

/**
 * Applies what the owner picked on the sheet to the save it belongs to. Categories
 * are only ever added here, never taken away (spec 2.1: a re-save never
 * removes categories). Sending the same picks twice changes nothing. A save of
 * a link that was already saved applies to that bookmark (SAVE-4).
 */
export async function applySheet(
  supabase: Db,
  clientSaveId: string,
  categoryIds: string[],
  note: string,
  savedOn = "",
): Promise<{ ok: true; id: string } | { ok: false; status: number; error: string }> {
  const found = await bookmarkOfSave(supabase, clientSaveId);
  if (found === "error") return { ok: false, status: 500, error: "Couldn't find the save." };
  // Not there yet: the phone sends the save first, so this is only a retry's race.
  if (!found) return { ok: false, status: 404, error: "That save hasn't arrived yet." };
  const id = found.id;

  if (!(await addCategories(supabase, id, categoryIds))) {
    return { ok: false, status: 500, error: "Couldn't add the categories." };
  }

  const merged = found.repeat
    ? noteForRepeat(found.note, note, savedOn)
    : noteWithSheet(found.note, note);
  if (merged !== null) {
    const out = await supabase.from("bookmarks").update({ note: merged }).eq("id", id);
    if (out.error) return { ok: false, status: 500, error: "Couldn't add the note." };
  }
  return { ok: true, id };
}
