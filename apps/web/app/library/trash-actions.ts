"use server";

import { revalidatePath } from "next/cache";
import { createSupabase } from "@/lib/supabase/server";
import { changedTestLibrary, testChanges, testServerMood, testTrashed } from "./test-library";

type Done = { ok: true } | { ok: false; error: string };

const notSetUp: Done = { ok: false, error: "Trash isn't set up on this copy of Shoebox yet." };

/**
 * Deletes one bookmark in Trash for good (spec 4.5: Delete forever). The
 * database refuses anything that isn't in Trash. The screen runs this only
 * once its Undo notice has gone.
 */
export async function deleteBookmarkForever(id: string): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) {
    if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return notSetUp;
    if ((await testServerMood()).fail)
      return { ok: false, error: "Couldn't delete it. It's still in Trash." };
    const changes = await testChanges();
    changes.set(id, { ...changes.get(id), gone: true });
    revalidatePath("/", "layout");
    return { ok: true };
  }
  const { error } = await supabase
    .from("bookmarks")
    .delete()
    .eq("id", id)
    .not("deleted_at", "is", null);
  if (error) return { ok: false, error: "Couldn't delete it. It's still in Trash." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Deletes a category in Trash for good, with the subcategories that went with it (spec 4.5). */
export async function deleteCategoryForever(id: string): Promise<Done> {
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
  const { error } = await supabase.rpc("delete_category_forever", { category: id });
  if (error) return { ok: false, error: "Couldn't delete the category. It's still in Trash." };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Empty Trash (spec 4.5): everything in Trash goes for good. Asked once first, on screen. */
export async function emptyTrash(): Promise<Done> {
  const supabase = await createSupabase();
  if (!supabase) {
    if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return notSetUp;
    if ((await testServerMood()).fail)
      return { ok: false, error: "Couldn't empty Trash. Nothing was deleted; try again." };
    const changes = await testChanges();
    for (const b of await changedTestLibrary())
      if (b.trashed) changes.set(b.id, { ...changes.get(b.id), gone: true });
    (await testTrashed()).clear();
    revalidatePath("/", "layout");
    return { ok: true };
  }
  const { error } = await supabase.rpc("empty_trash");
  if (error) return { ok: false, error: "Couldn't empty Trash. Nothing was deleted; try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}
