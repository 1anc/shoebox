"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { newItemFromText } from "@shoebox/core/capture";
import { saveItem, type SaveResult } from "@/lib/capture/save";
import { loadRepeatSaves, recordOpen, type SaveEntry } from "@/lib/rediscover/activity";
import { runDueJobs } from "@/lib/jobs/worker";
import { createSupabase } from "@/lib/supabase/server";

/**
 * "+ New" (spec 1b, NAV-1). Writes the bookmark at once as the signed-in
 * person and queues the slow work (fetching details) for the background.
 * `clientSaveId` is made when the box opens, so a save sent twice is kept
 * once (SAVE-10).
 */
export async function saveNew(text: string, clientSaveId: string): Promise<SaveResult> {
  const item = newItemFromText(text);
  if (!item) return { ok: false, error: "Paste a link or write something first." };
  const supabase = await createSupabase();
  if (!supabase) {
    // The browser tests pretend the save worked, so the save sheet can be tested.
    if (process.env.SHOEBOX_TEST_LIBRARY === "1") {
      const { testLibrary, testServerMood } = await import("./test-library");
      if ((await testServerMood()).fail) return { ok: false, error: "Couldn't save. Try again." };
      // A link the test library already has is "already saved" (SAVE-4).
      const there = testLibrary.find((b) => b.url && b.url === item.url);
      if (there) return { ok: true, id: there.id, already: true, noteAdded: false };
      return { ok: true, id: "new", already: false };
    }
    return { ok: false, error: "Saving isn't set up on this copy of Shoebox yet." };
  }
  return saveItem(supabase, item, "web", clientSaveId, () => revalidatePath("/", "layout"));
}

/**
 * Retry now (spec 2.3) for a bookmark that needs details: queues a fresh
 * try, as the signed-in person, and runs the worker straight after the
 * answer, so the button never waits for the page.
 */
export async function retryDetails(bookmarkId: string): Promise<{ ok: boolean }> {
  const supabase = await createSupabase();
  if (!supabase) return { ok: false };
  // Row Level Security limits this to the person's own bookmark.
  const marked = await supabase
    .from("bookmarks")
    .update({ processing_state: "pending" })
    .eq("id", bookmarkId)
    .eq("processing_state", "needs_details")
    .neq("url", "")
    .select("id");
  if (marked.error || !marked.data.length) return { ok: false };
  const job = await supabase
    .from("jobs")
    .insert({ type: "fetch_details", bookmark_id: bookmarkId });
  if (job.error) {
    await supabase
      .from("bookmarks")
      .update({ processing_state: "needs_details" })
      .eq("id", bookmarkId);
    return { ok: false };
  }
  after(async () => {
    await runDueJobs().catch((err: unknown) => console.error("Job worker failed", err));
    revalidatePath("/", "layout");
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * A bookmark was opened in the web app (spec 6.2): counts the open. Nothing
 * refreshes, so reading is never interrupted.
 */
export async function bookmarkOpened(id: string): Promise<void> {
  const supabase = await createSupabase();
  if (!supabase) return;
  await recordOpen(supabase, id, "web");
}

/**
 * A bookmark's later saves for its Save history (spec 2.1), oldest first.
 * Null when they couldn't be loaded; empty without Supabase (browser tests).
 */
export async function repeatSaves(id: string): Promise<SaveEntry[] | null> {
  const supabase = await createSupabase();
  if (!supabase) return [];
  return loadRepeatSaves(supabase, id).catch((err: unknown) => {
    console.error(err);
    return null;
  });
}
