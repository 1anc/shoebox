"use server";

import { revalidatePath } from "next/cache";
import { createSupabase } from "@/lib/supabase/server";
import { changedTestLibrary, testChanges, testServerMood, testTrashed } from "./test-library";

type Done = { ok: true } | { ok: false; error: string };

const notSetUp: Done = { ok: false, error: "Trash isn't set up on this copy of Shoebox yet." };

/**
 * A time as the database sent it. A page from before Issue 175 sends none:
 * without one nothing may be deleted.
 */
const isTime = (t: unknown): t is string => typeof t === "string" && !Number.isNaN(Date.parse(t));

/**
 * Deletes one bookmark in Trash for good (spec 4.5: Delete forever). The
 * database refuses anything that isn't in Trash. The screen runs this only
 * once its Undo notice has gone, so it sends the `deletedAt` it showed: a
 * bookmark restored since then, or trashed again, stays.
 */
export async function deleteBookmarkForever(id: string, deletedAt: string): Promise<Done> {
  if (!isTime(deletedAt)) return { ok: false, error: "Couldn't delete it. It's still in Trash." };
  const supabase = await createSupabase();
  if (!supabase) {
    if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return notSetUp;
    if ((await testServerMood()).fail)
      return { ok: false, error: "Couldn't delete it. It's still in Trash." };
    const changes = await testChanges();
    const now = changes.get(id);
    if (now?.trashed && now.trashedAt === deletedAt) changes.set(id, { ...now, gone: true });
    revalidatePath("/", "layout");
    return { ok: true };
  }
  const { error } = await supabase
    .from("bookmarks")
    .delete()
    .eq("id", id)
    .eq("deleted_at", deletedAt);
  if (error) return { ok: false, error: "Couldn't delete it. It's still in Trash." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Deletes a category in Trash for good, with the subcategories that went with
 * it (spec 4.5). `deletedAt` works as for a bookmark.
 */
export async function deleteCategoryForever(id: string, deletedAt: string): Promise<Done> {
  if (!isTime(deletedAt))
    return { ok: false, error: "Couldn't delete the category. It's still in Trash." };
  const supabase = await createSupabase();
  if (!supabase) {
    if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return notSetUp;
    if ((await testServerMood()).fail)
      return { ok: false, error: "Couldn't delete the category. It's still in Trash." };
    // The test categories only leave Trash here.
    (await testTrashed()).delete(id);
    revalidatePath("/", "layout");
    return { ok: true };
  }
  const { error } = await supabase.rpc("delete_category_forever", {
    category: id,
    trashed: deletedAt,
  });
  if (error) return { ok: false, error: "Couldn't delete the category. It's still in Trash." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Empty Trash (spec 4.5): what was in Trash when the owner confirmed goes for
 * good. `upTo` is the newest `deletedAt` on the screen at that moment;
 * anything trashed later stays (Issue 175).
 */
export async function emptyTrash(upTo: string): Promise<Done> {
  if (!isTime(upTo))
    return { ok: false, error: "Couldn't empty Trash. Nothing was deleted; try again." };
  const supabase = await createSupabase();
  if (!supabase) {
    if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return notSetUp;
    if ((await testServerMood()).fail)
      return { ok: false, error: "Couldn't empty Trash. Nothing was deleted; try again." };
    const changes = await testChanges();
    for (const b of await changedTestLibrary())
      if (b.trashed && b.trashedAt! <= upTo)
        changes.set(b.id, { ...changes.get(b.id), gone: true });
    (await testTrashed()).clear();
    revalidatePath("/", "layout");
    return { ok: true };
  }
  const { error } = await supabase.rpc("empty_trash", { up_to: upTo });
  if (error) return { ok: false, error: "Couldn't empty Trash. Nothing was deleted; try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}
