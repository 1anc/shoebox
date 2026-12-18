import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Enum } from "@shoebox/db";

/**
 * Opens and the Save history (spec 2.1 and 6.2, Issue #16). The rediscover
 * module owns `activity_events`; other code records and reads activity only
 * through these functions. Everything runs as the signed-in person, so Row
 * Level Security keeps each person to their own bookmarks.
 */

type Db = SupabaseClient<Database>;
export type Device = Enum<"saved_via">;

/** One line of a bookmark's Save history. */
export type SaveEntry = { at: string; device: Device };

/**
 * Saving a link that is already saved (spec 2.1, SAVE-8): adds a dated entry
 * to its Save history. The first save date (bookmarks.saved_at) never changes.
 * `clientSaveId` is the id the device made for this save, so the same repeat
 * sent twice is kept once (SAVE-10). Never throws: the save itself already
 * worked, so a missing entry is logged, not shown.
 */
export async function recordRepeatSave(
  supabase: Db,
  bookmarkId: string,
  device: Device,
  clientSaveId: string,
): Promise<void> {
  const { error } = await supabase.from("activity_events").insert({
    bookmark_id: bookmarkId,
    event: "saved",
    device,
    client_save_id: clientSaveId,
  });
  // 23505: this repeat was already recorded (the same save sent twice).
  if (error && error.code !== "23505") {
    console.error("Couldn't add to the Save history", error.message);
  }
}

/**
 * Opening a bookmark (spec 6.2): updates last_opened_at and open_count and
 * keeps an 'opened' event, in one database call. Bookmarks in Trash are
 * skipped. Never throws: counting an open must not get in the way of reading.
 */
export async function recordOpen(supabase: Db, bookmarkId: string, device: Device): Promise<void> {
  const { error } = await supabase.rpc("record_open", { bookmark: bookmarkId, via: device });
  if (error) console.error("Couldn't record an open", error.message);
}

/**
 * A bookmark's later saves, oldest first. The first save is the bookmark
 * itself (saved_at and saved_via), so it isn't in this list.
 */
export async function loadRepeatSaves(supabase: Db, bookmarkId: string): Promise<SaveEntry[]> {
  const { data, error } = await supabase
    .from("activity_events")
    .select("at, device")
    .eq("bookmark_id", bookmarkId)
    .eq("event", "saved")
    .order("at", { ascending: true });
  if (error) throw new Error(`Couldn't load the Save history: ${error.message}`);
  return data;
}
