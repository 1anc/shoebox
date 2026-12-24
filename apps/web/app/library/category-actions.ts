"use server";

import { revalidatePath } from "next/cache";
import { nameProblem, readHabits, type CategoryHabits } from "@shoebox/core/organize";
import { createSupabase } from "@/lib/supabase/server";
import { ICONS } from "@shoebox/ui/shoebox/icon-catalog";
import { testCategories } from "./load";
import { testChanges, testMadeCategories, testServerMood, testTrashed } from "./test-library";

/**
 * Creates a category (spec 2.1: "+ Create" in the picker). The database
 * checks the same rules again (3 levels, unique among siblings).
 */
export async function createCategory(
  name: string,
  parentId: string | null,
  /** Made by the screen, so it can show the category before the server answers (pattern 14). */
  id?: string,
): Promise<{ id: string } | { error: string }> {
  const supabase = await createSupabase();
  if (!supabase) {
    if (process.env.SHOEBOX_TEST_LIBRARY !== "1")
      return { error: "Categories aren't set up on this copy of Shoebox yet." };
    if ((await testServerMood()).fail) return { error: "Couldn't save that change. Try again." };
    const made = { id: id ?? `test-${name.trim().toLowerCase()}`, name: name.trim() };
    (await testMadeCategories()).push({
      ...made,
      parent_id: parentId,
      icon: "",
      pinned: false,
      count: 0,
    });
    revalidatePath("/", "layout");
    return { id: made.id };
  }
  const siblings = await supabase
    .from("categories")
    .select("id, name, parent_id")
    .is("deleted_at", null);
  const problem = nameProblem(name, parentId, siblings.data ?? []);
  if (problem) return { error: problem };
  const { data, error } = await supabase
    .from("categories")
    .insert({ ...(id ? { id } : {}), name: name.trim(), parent_id: parentId })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505")
      return { error: `There's already a category called “${name.trim()}” here.` };
    if (error.code === "23514") return { error: "Categories can be at most 3 levels deep." };
    return { error: "Couldn't create the category. Check your connection and try again." };
  }
  revalidatePath("/", "layout");
  return { id: data.id };
}

/**
 * Puts a bookmark in exactly these categories (spec 4.1). Categories the owner
 * unticked are marked as taken out, never deleted, and ticking one again
 * reuses its row. With none ticked, the bookmark is in the Inbox (spec 2.4).
 */
export async function setBookmarkCategories(
  bookmarkId: string,
  categoryIds: string[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = await createSupabase();
  if (!supabase) {
    const done = await notSetUp();
    if (done.ok) {
      // The browser tests keep the new categories, as a database would.
      const all = [...testCategories, ...(await testMadeCategories())];
      const changes = await testChanges();
      const categories = categoryIds.flatMap((id) => {
        const c = all.find((x) => x.id === id);
        return c ? [{ id: c.id, name: c.name, icon: c.icon }] : [];
      });
      changes.set(bookmarkId, { ...changes.get(bookmarkId), categories });
      revalidatePath("/", "layout");
    }
    return done;
  }
  const failed = { ok: false as const, error: "Couldn't change the categories. Try again." };

  const now = await supabase
    .from("bookmark_categories")
    .select("category_id")
    .eq("bookmark_id", bookmarkId)
    .is("deleted_at", null);
  if (now.error) return failed;
  const live = now.data.map((l) => l.category_id);
  const removed = live.filter((id) => !categoryIds.includes(id));
  // Only new ones: a link that's already there keeps who added it.
  const added = categoryIds.filter((id) => !live.includes(id));

  if (added.length) {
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
    if (put.error) return failed;
  }
  if (removed.length) {
    const out = await supabase
      .from("bookmark_categories")
      .update({ deleted_at: new Date().toISOString() })
      .eq("bookmark_id", bookmarkId)
      .in("category_id", removed);
    if (out.error) return failed;
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

type Done = { ok: true } | { ok: false; error: string };
/**
 * Without Supabase, changes can't be stored. The browser tests (which set
 * SHOEBOX_TEST_LIBRARY) pretend they worked, so the screens around them can
 * be tested; anywhere else this says why nothing happened.
 */
async function notSetUp(): Promise<Done> {
  if (process.env.SHOEBOX_TEST_LIBRARY !== "1")
    return { ok: false, error: "Categories aren't set up on this copy of Shoebox yet." };
  // The browser tests can slow the server down or make it refuse (pattern 14).
  if ((await testServerMood()).fail)
    return { ok: false, error: "Couldn't save that change. Try again." };
  return { ok: true };
}

/** Pins or unpins a category (spec 4.1). Pinned ones show first in the sidebar. */
export async function pinCategory(id: string, pinned: boolean): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return notSetUp();
  const { error } = await supabase.from("categories").update({ pinned }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't change the pin. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Renames a category (spec 4.1), with the same name rules as creating one. */
export async function renameCategory(id: string, name: string): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return notSetUp();
  const all = await supabase
    .from("categories")
    .select("id, name, parent_id")
    .is("deleted_at", null);
  const me = all.data?.find((c) => c.id === id);
  if (!me) return { ok: false, error: "This category is gone. Reload the page." };
  const others = (all.data ?? []).filter((c) => c.id !== id);
  const problem = nameProblem(name, me.parent_id, others);
  if (problem) return { ok: false, error: problem };
  const { error } = await supabase.from("categories").update({ name: name.trim() }).eq("id", id);
  if (error) {
    if (error.code === "23505")
      return { ok: false, error: `There's already a category called “${name.trim()}” here.` };
    return { ok: false, error: "Couldn't rename the category. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Moves a category, with everything inside it, under another one or to the
 * top level (spec 4.1). The database refuses places deeper than 3 levels,
 * inside itself, or next to a category with the same name.
 */
export async function moveCategory(id: string, parentId: string | null): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return notSetUp();
  const { error } = await supabase.from("categories").update({ parent_id: parentId }).eq("id", id);
  if (error) {
    if (error.code === "23505")
      return { ok: false, error: "There's already a category with this name there." };
    if (error.code === "23514")
      return { ok: false, error: "Categories can be at most 3 levels deep." };
    return { ok: false, error: "Couldn't move the category. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * How many bookmarks would go back to the Inbox if these categories (one
 * category and everything inside it) went to Trash: those with no live
 * category outside them (spec 4.1, the question before Move to Trash).
 */
export async function inboxIfTrashed(ids: string[]): Promise<number> {
  const supabase = await createSupabase();
  if (!supabase || !ids.length) return 0;
  const inside = await supabase
    .from("bookmark_categories")
    .select("bookmark_id, bookmarks!inner(deleted_at, status)")
    .in("category_id", ids)
    .is("deleted_at", null)
    .is("bookmarks.deleted_at", null)
    .eq("bookmarks.status", "active");
  const affected = [...new Set((inside.data ?? []).map((l) => l.bookmark_id))];
  if (!affected.length) return 0;
  const elsewhere = await supabase
    .from("bookmark_categories")
    .select("bookmark_id, categories!inner(deleted_at)")
    .in("bookmark_id", affected)
    .not("category_id", "in", `(${ids.join(",")})`)
    .is("deleted_at", null)
    .is("categories.deleted_at", null);
  const kept = new Set((elsewhere.data ?? []).map((l) => l.bookmark_id));
  return affected.filter((b) => !kept.has(b)).length;
}

/** Moves a category and its subcategories to Trash (spec 4.1); Undo restores them. */
export async function trashCategory(id: string): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) {
    const done = await notSetUp();
    if (done.ok) testTrashed.add(id);
    revalidatePath("/", "layout");
    return done;
  }
  const { error } = await supabase.rpc("trash_category", { category: id });
  if (error) return { ok: false, error: "Couldn't move the category to Trash. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Brings a category back from Trash with everything that went with it (spec 4.1). */
export async function restoreCategory(id: string): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) {
    const done = await notSetUp();
    if (done.ok) testTrashed.delete(id);
    revalidatePath("/", "layout");
    return done;
  }
  const { error } = await supabase.rpc("restore_category", { category: id });
  if (error) return { ok: false, error: "Couldn't bring the category back. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Gives a category a Lucide icon from the picker's catalogue, or the folder with "" (spec 4.2). */
export async function setCategoryIcon(id: string, icon: string): Promise<Done> {
  if (icon && !ICONS.some((i) => i.name === icon))
    return { ok: false, error: "That icon isn't in the list. Pick another one." };
  const supabase = await createSupabase();
  if (!supabase) return notSetUp();
  const { error } = await supabase.from("categories").update({ icon }).eq("id", id);
  if (error) return { ok: false, error: "Couldn't change the icon. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Made-up habits for the browser tests, which have no database. */
const testHabits: CategoryHabits = {
  recent: ["travel"],
  biggest: ["food", "homelab", "bread"],
  sites: { "theperfectloaf.com": ["bread"], "r/homelab": ["homelab"] },
};

/** How the owner has used their categories, for the picker's guesses (spec 2.1). */
export async function loadCategoryHabits(): Promise<CategoryHabits | null> {
  const supabase = await createSupabase();
  if (!supabase) return process.env.SHOEBOX_TEST_LIBRARY === "1" ? testHabits : null;
  const { data, error } = await supabase.rpc("category_habits");
  return error ? null : readHabits(data);
}
