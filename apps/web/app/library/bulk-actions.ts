"use server";

import { revalidatePath } from "next/cache";
import { createSupabase } from "@/lib/supabase/server";
import { addTag, removeTag } from "./tag-actions";
import { testCategories } from "./load";
import { changedTestLibrary, testChanges, testServerMood } from "./test-library";
import type { TagRef } from "./types";

/**
 * Select many (spec 4.5): the same changes as on one bookmark, for several
 * at once. Each returns what it changed, so Undo puts back exactly that.
 */

type Done = { ok: true } | { ok: false; error: string };
type Change = { favorite?: boolean; archived?: boolean; trashed?: boolean };

const refused = { ok: false as const, error: "Couldn't save that change. Try again." };

/**
 * The browser tests' categories: adds or takes out links in memory, so the
 * list shows them after the server answers, like the real database.
 */
async function testLinks(links: AddedLink[], add: boolean): Promise<Done> {
  if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return notSetUp;
  if ((await testServerMood()).fail) return refused;
  const changes = await testChanges();
  const now = await changedTestLibrary();
  for (const b of now) {
    const mine = links.filter((l) => l.bookmark_id === b.id).map((l) => l.category_id);
    if (!mine.length) continue;
    const kept = b.categories.filter((c) => !c.id || !mine.includes(c.id));
    const added = add
      ? testCategories
          .filter((c) => mine.includes(c.id) && !b.categories.some((h) => h.id === c.id))
          .map((c) => ({ id: c.id, name: c.name, icon: c.icon }))
      : [];
    changes.set(b.id, { ...changes.get(b.id), categories: [...kept, ...added] });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const notSetUp = {
  ok: false as const,
  error: "Bookmarks aren't set up on this copy of Shoebox yet.",
};

/** The browser tests (no Supabase) keep changes in memory, one set per test. */
async function testChangeMany(ids: string[], change: Change): Promise<Done> {
  if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return notSetUp;
  if ((await testServerMood()).fail) return refused;
  const changes = await testChanges();
  for (const id of ids) changes.set(id, { ...changes.get(id), ...change });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** A pair of bookmark and category that was linked by addToCategories. */
export type AddedLink = { bookmark_id: string; category_id: string };

/**
 * Adds every selected bookmark to these categories (spec 4.5: Add to
 * category). It only adds: categories they already have stay as they are.
 * Returns the links that are new, for Undo.
 */
export async function addToCategories(
  ids: string[],
  categoryIds: string[],
): Promise<{ ok: true; added: AddedLink[] } | { ok: false; error: string }> {
  if (!ids.length || !categoryIds.length) return { ok: true, added: [] };
  const supabase = await createSupabase();
  if (!supabase) {
    const had = new Map((await changedTestLibrary()).map((b) => [b.id, b.categories]));
    const added = ids.flatMap((bookmark_id) =>
      categoryIds
        .filter((id) => !had.get(bookmark_id)?.some((c) => c.id === id))
        .map((category_id) => ({ bookmark_id, category_id })),
    );
    const done = await testLinks(added, true);
    return done.ok ? { ok: true, added } : done;
  }
  const failed = { ok: false as const, error: "Couldn't add them to the category. Try again." };
  const live = await supabase
    .from("bookmark_categories")
    .select("bookmark_id, category_id")
    .in("bookmark_id", ids)
    .in("category_id", categoryIds)
    .is("deleted_at", null);
  if (live.error) return failed;
  const has = new Set(live.data.map((l) => `${l.bookmark_id}/${l.category_id}`));
  const added = ids.flatMap((bookmark_id) =>
    categoryIds
      .filter((category_id) => !has.has(`${bookmark_id}/${category_id}`))
      .map((category_id) => ({ bookmark_id, category_id })),
  );
  if (added.length) {
    const put = await supabase.from("bookmark_categories").upsert(
      added.map((l) => ({
        ...l,
        added_by: "user" as const,
        added_at: new Date().toISOString(),
        deleted_at: null,
      })),
      { onConflict: "bookmark_id,category_id" },
    );
    if (put.error) return failed;
  }
  revalidatePath("/", "layout");
  return { ok: true, added };
}

/** Undo for addToCategories: takes out exactly the links it added. */
export async function takeOutOfCategories(added: AddedLink[]): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return testLinks(added, false);
  const now = new Date().toISOString();
  for (const categoryId of new Set(added.map((l) => l.category_id))) {
    const { error } = await supabase
      .from("bookmark_categories")
      .update({ deleted_at: now })
      .eq("category_id", categoryId)
      .in(
        "bookmark_id",
        added.filter((l) => l.category_id === categoryId).map((l) => l.bookmark_id),
      );
    if (error) return { ok: false, error: "Couldn't undo. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Adds one tag to every selected bookmark (spec 4.5), reusing an existing tag
 * with that name. Returns the tag and the bookmarks that didn't have it, for Undo.
 */
export async function tagMany(
  ids: string[],
  name: string,
): Promise<{ ok: true; tag: TagRef; added: string[] } | { ok: false; error: string }> {
  const supabase = await createSupabase();
  const before = supabase
    ? await supabase
        .from("bookmark_tags")
        .select("bookmark_id, tags!tag_id(name, deleted_at)")
        .in("bookmark_id", ids)
        .is("removed_at", null)
    : null;
  const key = name.trim().replace(/^#+/, "").toLowerCase();
  const hadIt = new Set(
    (before?.data ?? [])
      .filter((l) => l.tags && !l.tags.deleted_at && l.tags.name.toLowerCase() === key)
      .map((l) => l.bookmark_id),
  );
  if (!supabase) {
    // The browser tests' slow or refusing server, like the other changes.
    if ((await testServerMood()).fail) return refused;
    for (const b of await changedTestLibrary())
      if (ids.includes(b.id) && b.tags.some((t) => t.name.toLowerCase() === key)) hadIt.add(b.id);
  }
  let tag: TagRef | null = null;
  for (const id of ids) {
    const done = await addTag(id, name);
    if (!done.ok) return done;
    tag = done.tag;
  }
  if (!tag) return { ok: false, error: "Select some bookmarks first." };
  return { ok: true, tag, added: ids.filter((id) => !hadIt.has(id)) };
}

/** Stars or unstars the selected bookmarks (spec 4.5: Favorites). */
export async function favoriteMany(ids: string[], favorite: boolean): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return testChangeMany(ids, { favorite });
  const { error } = await supabase
    .from("bookmarks")
    .update({ is_favorite: favorite })
    .in("id", ids);
  if (error) return { ok: false, error: "Couldn't change the stars. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Archives the selected bookmarks, or brings them back (spec 4.5). */
export async function archiveMany(ids: string[], archived: boolean): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return testChangeMany(ids, { archived });
  const { error } = await supabase
    .from("bookmarks")
    .update({ status: archived ? "archived" : "active" })
    .in("id", ids);
  if (error) return { ok: false, error: "Couldn't archive them. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Moves the selected bookmarks to Trash (spec 4.5), keeping everything they had. */
export async function trashMany(ids: string[]): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return testChangeMany(ids, { trashed: true });
  const { error } = await supabase
    .from("bookmarks")
    .update({ deleted_at: new Date().toISOString() })
    .in("id", ids)
    .is("deleted_at", null);
  if (error) return { ok: false, error: "Couldn't move them to Trash. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Undo for trashMany. */
export async function restoreMany(ids: string[]): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return testChangeMany(ids, { trashed: false });
  const { error } = await supabase.from("bookmarks").update({ deleted_at: null }).in("id", ids);
  if (error) {
    if (error.code === "23505")
      return {
        ok: false,
        error: "One of these links was saved again meanwhile, so they stay in Trash.",
      };
    return { ok: false, error: "Couldn't bring them back. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Undo for tagMany: takes the tag off the bookmarks that didn't have it before. */
export async function untagMany(ids: string[], tagId: string): Promise<Done> {
  for (const id of ids) {
    const done = await removeTag(id, tagId);
    if (!done.ok) return done;
  }
  return { ok: true };
}
