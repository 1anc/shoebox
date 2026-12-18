import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@shoebox/db";
import { nameProblem } from "@shoebox/core/organize";

/**
 * The phone's save sheet (spec 2.1): the categories it offers, "+ Create",
 * and what the owner picked on it. The phone keeps a copy of the category list,
 * so searching on the sheet is instant, even offline.
 */

type Db = SupabaseClient<Database>;

/** How many categories the sheet offers as chips before anything is typed. */
export const SUGGESTIONS = 6;

export type PhoneCategory = { id: string; name: string; parent_id: string | null; icon: string };

/** Every category, plus the most used ones as suggestions (as the web's category editor). */
export async function phoneCategories(
  supabase: Db,
): Promise<{ categories: PhoneCategory[]; suggested: string[] } | null> {
  const [cats, counts] = await Promise.all([
    supabase.from("categories").select("id, name, parent_id, icon").is("deleted_at", null),
    supabase.rpc("category_counts"),
  ]);
  if (cats.error || counts.error) return null;
  const n = new Map(counts.data.map((c) => [c.category_id, c.bookmarks]));
  const suggested = [...cats.data]
    .sort((x, y) => (n.get(y.id) ?? 0) - (n.get(x.id) ?? 0))
    .slice(0, SUGGESTIONS)
    .map((c) => c.id);
  return { categories: cats.data, suggested };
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
 * Applies what the owner picked on the sheet to the save it belongs to. Categories
 * are only ever added here, never taken away (spec 2.1: a re-save never
 * removes categories). Sending the same picks twice changes nothing.
 */
export async function applySheet(
  supabase: Db,
  clientSaveId: string,
  categoryIds: string[],
  note: string,
): Promise<{ ok: true; id: string } | { ok: false; status: number; error: string }> {
  const found = await supabase
    .from("bookmarks")
    .select("id, note")
    .eq("client_save_id", clientSaveId)
    .maybeSingle();
  if (found.error) return { ok: false, status: 500, error: "Couldn't find the save." };
  // Not there yet: the phone sends the save first, so this is only a retry's race.
  if (!found.data) return { ok: false, status: 404, error: "That save hasn't arrived yet." };
  const id = found.data.id;

  if (categoryIds.length) {
    const now = await supabase
      .from("bookmark_categories")
      .select("category_id")
      .eq("bookmark_id", id)
      .is("deleted_at", null);
    if (now.error) return { ok: false, status: 500, error: "Couldn't add the categories." };
    const have = new Set(now.data.map((l) => l.category_id));
    const added = categoryIds.filter((c) => !have.has(c));
    if (added.length) {
      const put = await supabase.from("bookmark_categories").upsert(
        added.map((category_id) => ({
          bookmark_id: id,
          category_id,
          added_by: "user" as const,
          added_at: new Date().toISOString(),
          deleted_at: null,
        })),
        { onConflict: "bookmark_id,category_id" },
      );
      if (put.error) return { ok: false, status: 500, error: "Couldn't add the categories." };
    }
  }

  const merged = noteWithSheet(found.data.note ?? "", note);
  if (merged !== null) {
    const out = await supabase.from("bookmarks").update({ note: merged }).eq("id", id);
    if (out.error) return { ok: false, status: 500, error: "Couldn't add the note." };
  }
  return { ok: true, id };
}
