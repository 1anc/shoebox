"use server";

import { revalidatePath } from "next/cache";
import { openLedger } from "@/lib/changes/ledger";
import { createSupabase } from "@/lib/supabase/server";
import { addTag, removeTag } from "./tag-actions";
import { testCategories } from "./load";
import {
  changedTestLibrary,
  testChanges,
  testMadeCategories,
  testServerMood,
} from "./test-library";
import type { TagRef } from "./types";

/**
 * Select many (spec 4.5): the same changes as on one bookmark, for several
 * at once. Each returns what it changed, so Undo puts back exactly that.
 */

type Done = { ok: true } | { ok: false; error: string };
type Refused = Extract<Done, { ok: false }>;
type Change = { favorite?: boolean; archived?: boolean; trashed?: boolean };

const refused = { ok: false as const, error: "Couldn't save that change. Try again." };

/** The most bookmarks one change takes at once. */
const MAX_IDS = 1000;
const tooMany = { ok: false as const, error: `Select at most ${MAX_IDS} bookmarks at a time.` };

/** Ids in groups small enough for one request's address (`.in(...)` goes in the URL). */
function chunks(ids: string[], size = 100): string[][] {
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/**
 * The browser tests' categories: adds or takes out links in memory, so the
 * list shows them after the server answers, like the real database.
 */
async function testLinks(links: AddedLink[], add: boolean): Promise<Done> {
  if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return notSetUp;
  if ((await testServerMood()).fail) return refused;
  const changes = await testChanges();
  const now = await changedTestLibrary();
  const all = [...testCategories, ...(await testMadeCategories())];
  for (const b of now) {
    const mine = links.filter((l) => l.bookmark_id === b.id).map((l) => l.category_id);
    if (!mine.length) continue;
    const kept = b.categories.filter((c) => !c.id || !mine.includes(c.id));
    const added = add
      ? all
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
  /** Links to leave as they are: the owner changed those again since (Issue #168). */
  except: AddedLink[] = [],
): Promise<{ ok: true; added: AddedLink[] } | { ok: false; error: string }> {
  if (!ids.length || !categoryIds.length) return { ok: true, added: [] };
  if (ids.length > MAX_IDS) return tooMany;
  const wanted = (bookmark_id: string) =>
    categoryIds
      .filter((c) => !except.some((l) => l.bookmark_id === bookmark_id && l.category_id === c))
      .map((category_id) => ({ bookmark_id, category_id }));
  const supabase = await createSupabase();
  if (!supabase) {
    const had = new Map((await changedTestLibrary()).map((b) => [b.id, b.categories]));
    const added = ids
      .flatMap(wanted)
      .filter((l) => !had.get(l.bookmark_id)?.some((c) => c.id === l.category_id));
    const done = await testLinks(added, true);
    return done.ok ? { ok: true, added } : done;
  }
  const failed = { ok: false as const, error: "Couldn't add them to the category. Try again." };
  const live: AddedLink[] = [];
  for (const part of chunks(ids)) {
    const got = await supabase
      .from("bookmark_categories")
      .select("bookmark_id, category_id")
      .in("bookmark_id", part)
      .in("category_id", categoryIds)
      .is("deleted_at", null);
    if (got.error) return failed;
    live.push(...got.data);
  }
  const has = new Set(live.map((l) => `${l.bookmark_id}/${l.category_id}`));
  const added = ids.flatMap(wanted).filter((l) => !has.has(`${l.bookmark_id}/${l.category_id}`));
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

/**
 * What an earlier change added, from its own answer, so its Undo can be sent
 * (and kept) without waiting for that answer (Issue #168). Nothing when it was
 * never made.
 */
async function addedBy<T>(
  changeId: string,
): Promise<{ ok: true; added: T[]; tag?: TagRef } | Refused> {
  const made = await (await openLedger())?.look(changeId);
  if (!made) return { ok: false, error: "Couldn't undo. Try again." };
  if (made.state === "stuck" || made.state === "running")
    return {
      ok: false,
      error:
        "Shoebox was cut off while it added these, so it can't tell which were new. Nothing was taken out.",
    };
  const { added = [], tag } = (made.result ?? {}) as { added?: T[]; tag?: TagRef };
  return { ok: true, added, tag };
}

/**
 * Undo for addToCategories: takes out exactly the links that change added, as
 * far as they are for these bookmarks and categories.
 */
export async function undoAddToCategories(
  ids: string[],
  categoryIds: string[],
  changeId: string,
  /** Links to leave as they are: the owner changed those again since. */
  except: AddedLink[] = [],
): Promise<Done> {
  const by = await addedBy<AddedLink>(changeId);
  if (!by.ok) return by;
  const same = (a: AddedLink, b: AddedLink) =>
    a.bookmark_id === b.bookmark_id && a.category_id === b.category_id;
  return takeOutOfCategories(
    by.added.filter(
      (l) =>
        ids.includes(l.bookmark_id) &&
        categoryIds.includes(l.category_id) &&
        !except.some((e) => same(e, l)),
    ),
  );
}

async function takeOutOfCategories(added: AddedLink[]): Promise<Done> {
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
  if (!ids.length) return { ok: false, error: "Select some bookmarks first." };
  if (ids.length > MAX_IDS) return tooMany;
  const supabase = await createSupabase();
  const key = name.trim().replace(/^#+/, "").toLowerCase();
  // Which bookmarks already have this tag (by its name or one of its other
  // names), so Undo takes it off only the others. If that can't be read,
  // nothing is changed: an Undo that guessed could take off tags they had.
  const hadIt = new Set<string>();
  if (supabase) {
    const all = await supabase.from("tags").select("id, name, aliases").is("deleted_at", null);
    if (all.error) return { ok: false, error: "Couldn't add the tag. Try again." };
    const known =
      all.data.find((t) => t.name.toLowerCase() === key) ??
      all.data.find((t) => t.aliases.some((a) => a.toLowerCase() === key));
    if (known) {
      for (const part of chunks(ids)) {
        const before = await supabase
          .from("bookmark_tags")
          .select("bookmark_id")
          .eq("tag_id", known.id)
          .in("bookmark_id", part)
          .is("removed_at", null);
        if (before.error) return { ok: false, error: "Couldn't add the tag. Try again." };
        for (const l of before.data) hadIt.add(l.bookmark_id);
      }
    }
  } else {
    // The browser tests' slow or refusing server, like the other changes.
    if ((await testServerMood()).fail) return refused;
    for (const b of await changedTestLibrary())
      if (ids.includes(b.id) && b.tags.some((t) => t.name.toLowerCase() === key)) hadIt.add(b.id);
  }
  let tag: TagRef | null = null;
  const done: string[] = [];
  for (const id of ids) {
    const one = await addTag(id, name);
    if (!one.ok) {
      // All or nothing: the screen goes back for all of them, so the server does too.
      if (tag)
        await untagMany(
          done.filter((d) => !hadIt.has(d)),
          tag,
        );
      return one;
    }
    tag = one.tag;
    done.push(id);
  }
  if (!tag) return { ok: false, error: "Select some bookmarks first." };
  return { ok: true, tag, added: ids.filter((id) => !hadIt.has(id)) };
}

/** Stars or unstars the selected bookmarks (spec 4.5: Favorites). */
export async function favoriteMany(ids: string[], favorite: boolean): Promise<Done> {
  if (ids.length > MAX_IDS) return tooMany;
  const supabase = await createSupabase();
  if (!supabase) return testChangeMany(ids, { favorite });
  for (const part of chunks(ids)) {
    const { error } = await supabase
      .from("bookmarks")
      .update({ is_favorite: favorite })
      .in("id", part);
    if (error) return { ok: false, error: "Couldn't change the stars. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Archives the selected bookmarks, or brings them back (spec 4.5). */
export async function archiveMany(ids: string[], archived: boolean): Promise<Done> {
  if (ids.length > MAX_IDS) return tooMany;
  const supabase = await createSupabase();
  if (!supabase) return testChangeMany(ids, { archived });
  for (const part of chunks(ids)) {
    const { error } = await supabase
      .from("bookmarks")
      .update({ status: archived ? "archived" : "active" })
      .in("id", part)
      .is("deleted_at", null);
    if (error) return { ok: false, error: "Couldn't archive them. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Moves the selected bookmarks to Trash (spec 4.5), keeping everything they had. */
export async function trashMany(ids: string[]): Promise<Done> {
  if (ids.length > MAX_IDS) return tooMany;
  const supabase = await createSupabase();
  if (!supabase) return testChangeMany(ids, { trashed: true });
  const now = new Date().toISOString();
  for (const part of chunks(ids)) {
    const { error } = await supabase
      .from("bookmarks")
      .update({ deleted_at: now })
      .in("id", part)
      .is("deleted_at", null);
    if (error) return { ok: false, error: "Couldn't move them to Trash. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Undo for trashMany. */
export async function restoreMany(ids: string[]): Promise<Done> {
  if (ids.length > MAX_IDS) return tooMany;
  const supabase = await createSupabase();
  if (!supabase) return testChangeMany(ids, { trashed: false });
  for (const part of chunks(ids)) {
    const { error } = await supabase.from("bookmarks").update({ deleted_at: null }).in("id", part);
    if (error) {
      if (error.code === "23505")
        return {
          ok: false,
          error: "One of these links was saved again meanwhile, so they stay in Trash.",
        };
      return { ok: false, error: "Couldn't bring them back. Try again." };
    }
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Undo for tagMany: takes the tag off the bookmarks that didn't have it before. */
async function untagMany(ids: string[], tag: TagRef): Promise<Done> {
  for (const id of ids) {
    const done = await removeTag(id, tag);
    if (!done.ok) return done;
  }
  return { ok: true };
}

/** Undo for tagMany: takes the tag off the bookmarks that didn't have it before that change. */
export async function undoTagMany(ids: string[], _name: string, changeId: string): Promise<Done> {
  const by = await addedBy<string>(changeId);
  if (!by.ok) return by;
  if (!by.tag) return { ok: true };
  return untagMany(
    by.added.filter((id) => ids.includes(id)),
    by.tag,
  );
}
