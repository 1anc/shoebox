"use server";

import { revalidatePath } from "next/cache";
import { createSupabase } from "@/lib/supabase/server";
import { changedTestLibrary, testChanges } from "./test-library";
import type { TagRef } from "./types";

type Done = { ok: true } | { ok: false; error: string };

/** A tag name as stored: spaces at the ends and a typed "#" taken off. */
function clean(name: string): string {
  return name.trim().replace(/^#+/, "").trim();
}

function nameProblem(name: string): string | null {
  if (!name) return "Type a name for the tag.";
  if (name.length > 50) return "Tag names can be at most 50 characters.";
  return null;
}

const notSetUp: Done = { ok: false, error: "Tags aren't set up on this copy of Shoebox yet." };

/** The browser tests (no Supabase) keep a bookmark's tags in memory. */
async function setTestTags(
  bookmarkId: string,
  change: (tags: TagRef[]) => TagRef[],
): Promise<Done> {
  if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return notSetUp;
  const b = (await changedTestLibrary()).find((x) => x.id === bookmarkId);
  if (!b) return { ok: false, error: "This bookmark is gone. Reload the page." };
  const changes = await testChanges();
  changes.set(bookmarkId, { ...changes.get(bookmarkId), tags: change(b.tags) });
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Adds a tag to a bookmark (spec 4.3). An existing tag with the same name,
 * ignoring capitals, or with this name as an alias ("recipes" after a merge
 * into "recipe") is reused; otherwise a new tag is made. Adding a tag that
 * was removed from this bookmark brings the same link back, now as the owner's.
 */
export async function addTag(
  bookmarkId: string,
  typed: string,
): Promise<{ ok: true; tag: TagRef } | { ok: false; error: string }> {
  const name = clean(typed);
  const problem = nameProblem(name);
  if (problem) return { ok: false, error: problem };
  const supabase = await createSupabase();
  if (!supabase) {
    const tag = { id: `tag-${name.toLowerCase()}`, name };
    const done = await setTestTags(bookmarkId, (tags) =>
      tags.some((t) => t.id === tag.id) ? tags : [...tags, tag],
    );
    return done.ok ? { ok: true, tag } : done;
  }
  const failed = { ok: false as const, error: "Couldn't add the tag. Try again." };

  const all = await supabase.from("tags").select("id, name, aliases").is("deleted_at", null);
  if (all.error) return failed;
  const key = name.toLowerCase();
  let tag =
    all.data.find((t) => t.name.toLowerCase() === key) ??
    all.data.find((t) => t.aliases.some((a) => a.toLowerCase() === key));
  if (!tag) {
    const made = await supabase.from("tags").insert({ name }).select("id, name, aliases").single();
    // Another change may have made it a moment ago.
    const there = made.error
      ? await supabase.from("tags").select("id, name, aliases").is("deleted_at", null)
      : null;
    tag = made.data ?? there?.data?.find((t) => t.name.toLowerCase() === key);
    if (!tag) return failed;
  }
  const link = await supabase.from("bookmark_tags").upsert(
    {
      bookmark_id: bookmarkId,
      tag_id: tag.id,
      added_by: "user",
      removed_at: null,
      confidence: null,
    },
    { onConflict: "bookmark_id,tag_id" },
  );
  if (link.error) return failed;
  revalidatePath("/", "layout");
  return { ok: true, tag: { id: tag.id, name: tag.name } };
}

/**
 * Takes a tag off a bookmark (spec 4.3). The link is marked, not removed, so
 * an AI tag taken off is never added to this bookmark again (TAG-1).
 */
export async function removeTag(bookmarkId: string, tag: TagRef): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return setTestTags(bookmarkId, (tags) => tags.filter((t) => t.id !== tag.id));
  const { error } = await supabase
    .from("bookmark_tags")
    .update({ removed_at: new Date().toISOString() })
    .eq("bookmark_id", bookmarkId)
    .eq("tag_id", tag.id);
  if (error) return { ok: false, error: "Couldn't remove the tag. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Undo for removeTag: the same link comes back, as it was (still AI's if it was). */
export async function restoreTag(bookmarkId: string, tag: TagRef): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return setTestTags(bookmarkId, (tags) => [...tags, tag]);
  const { error } = await supabase
    .from("bookmark_tags")
    .update({ removed_at: null })
    .eq("bookmark_id", bookmarkId)
    .eq("tag_id", tag.id);
  if (error) return { ok: false, error: "Couldn't put the tag back. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Renames a tag everywhere (spec 4.3). A name another tag already has is
 * refused, with a pointer to Merge, so two tags never quietly become one.
 */
export async function renameTag(id: string, typed: string): Promise<Done> {
  const name = clean(typed);
  const problem = nameProblem(name);
  if (problem) return { ok: false, error: problem };
  const supabase = await createSupabase();
  if (!supabase) return process.env.SHOEBOX_TEST_LIBRARY === "1" ? { ok: true } : notSetUp;
  const { error } = await supabase.from("tags").update({ name }).eq("id", id);
  if (error) {
    if (error.code === "23505")
      return {
        ok: false,
        error: `There's already a tag called “${name}”. Use Merge into… to make them one.`,
      };
    return { ok: false, error: "Couldn't rename the tag. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Merges one tag into another (spec 4.3): every bookmark with the first gets
 * the second, and the first name is kept as an alias, so typing it later
 * finds the merged tag. Undo: unmergeTags.
 */
export async function mergeTags(sourceId: string, targetId: string): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return process.env.SHOEBOX_TEST_LIBRARY === "1" ? { ok: true } : notSetUp;
  const { error } = await supabase.rpc("merge_tags", { source: sourceId, target: targetId });
  if (error) return { ok: false, error: "Couldn't merge the tags. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Undo for mergeTags: the first tag comes back with the bookmarks it had. */
export async function unmergeTags(sourceId: string, targetId: string): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return process.env.SHOEBOX_TEST_LIBRARY === "1" ? { ok: true } : notSetUp;
  const { error } = await supabase.rpc("unmerge_tags", { source: sourceId, target: targetId });
  if (error) return { ok: false, error: "Couldn't undo the merge. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Removes a tag from every bookmark (spec 4.3). The tag is marked removed,
 * not deleted, so Undo brings it back on the same bookmarks.
 */
export async function deleteTag(id: string, deleted = true): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) return process.env.SHOEBOX_TEST_LIBRARY === "1" ? { ok: true } : notSetUp;
  const { error } = await supabase
    .from("tags")
    .update({ deleted_at: deleted ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) {
    if (error.code === "23505")
      return {
        ok: false,
        error: "A new tag with this name exists now, so this one can't come back.",
      };
    return { ok: false, error: "Couldn't remove the tag. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
