import type { SupabaseClient } from "@supabase/supabase-js";
import { after } from "next/server";
import { mergeNote, type NewItem } from "@shoebox/core/capture";
import type { Database, Enum } from "@shoebox/db";
import { runDueJobs } from "@/lib/jobs/worker";
import { recordRepeatSave } from "@/lib/rediscover/activity";

export type SaveResult =
  | { ok: true; id: string; already: false }
  /** Already in the library. `noteAdded`: the new note text was added to it. */
  | { ok: true; id: string; already: true; noteAdded: boolean }
  | { ok: false; error: string };

/**
 * Writes a bookmark at once, as the signed-in person, and queues the slow
 * work (fetching details) for the background. Used by "+ New" and by the
 * Vivaldi extension, so both follow the same rules. `clientSaveId` is made on
 * the device, so a save sent twice is kept once (SAVE-10). `onChange` runs
 * when the library changed, so the web app can refresh its list.
 */
export async function saveItem(
  supabase: SupabaseClient<Database>,
  item: NewItem,
  savedVia: Enum<"saved_via">,
  clientSaveId: string,
  onChange: () => void = () => {},
): Promise<SaveResult> {
  const { data, error } = await supabase
    .from("bookmarks")
    .insert({ ...item, saved_via: savedVia, client_save_id: clientSaveId })
    .select("id")
    .single();

  if (error) {
    // Already saved: the same save sent twice, or a link that's already in the library.
    if (error.code === "23505") {
      // The same save sent twice (a double tap): nothing more to do.
      const repeat = await supabase
        .from("bookmarks")
        .select("id")
        .eq("client_save_id", clientSaveId)
        .maybeSingle();
      if (repeat.data) return { ok: true, id: repeat.data.id, already: true, noteAdded: false };
      // A link that's already in the library: add any new note text (spec 2.1,
      // Issue #73) and a dated entry to its Save history (SAVE-8, Issue #16).
      if (item.normalized_url) {
        const existing = await supabase
          .from("bookmarks")
          .select("id, note")
          .is("deleted_at", null)
          .eq("normalized_url", item.normalized_url)
          .limit(1)
          .maybeSingle();
        if (existing.data) {
          await recordRepeatSave(supabase, existing.data.id, savedVia, clientSaveId);
          const note = mergeNote(existing.data.note, item.note);
          if (note !== null) {
            const updated = await supabase
              .from("bookmarks")
              .update({ note })
              .eq("id", existing.data.id);
            if (updated.error) {
              return {
                ok: false,
                error: "Already saved, but the note couldn't be added. Try again.",
              };
            }
            onChange();
          }
          return { ok: true, id: existing.data.id, already: true, noteAdded: note !== null };
        }
      }
    }
    return { ok: false, error: "Couldn't save. Check your connection and try again." };
  }

  if (item.url) {
    const job = await supabase.from("jobs").insert({ type: "fetch_details", bookmark_id: data.id });
    // The bookmark is saved either way; a missing job shows up as "processing".
    if (job.error) console.error("Couldn't queue fetch_details", job.error.message);
    // A new job calls the worker straight away, after the answer has gone back,
    // so saving never waits for it (architecture pattern 1).
    after(async () => {
      await runDueJobs(undefined, { first: data.id }).catch((err: unknown) =>
        console.error("Job worker failed", err),
      );
      onChange();
    });
  }
  onChange();
  return { ok: true, id: data.id, already: false };
}
