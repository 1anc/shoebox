import { extensionAuth as bearerAuth, json, readBody, text } from "@/lib/extension/auth";
import { takeBackRepeatSave } from "@/lib/rediscover/activity";

/**
 * "Saved · Undo" on the phone (spec 2.1, SAVE-7): takes back the save just
 * made. It goes to Trash, like any removal (product rule 3). Only the
 * bookmark this save created can be taken back: a link saved before stays,
 * and only this save's entry leaves its Save history ("Saved again · Undo").
 */
export async function POST(request: Request) {
  const auth = await bearerAuth(request);
  if (!auth.ok) return auth.response;
  const clientSaveId = text((await readBody(request))?.clientSaveId, 100);
  if (!clientSaveId) return json({ ok: false, error: "Which save?" }, 400);
  const { data, error } = await auth.supabase
    .from("bookmarks")
    .update({ deleted_at: new Date().toISOString() })
    .eq("client_save_id", clientSaveId)
    .is("deleted_at", null)
    .select("id");
  if (error) return json({ ok: false, error: "Couldn't undo the save. Try again." }, 500);
  if (data.length) return json({ ok: true, undone: data.length });
  // A repeat save of a link already in the library: the bookmark stays (spec 2.1).
  try {
    return json({ ok: true, undone: await takeBackRepeatSave(auth.supabase, clientSaveId) });
  } catch {
    return json({ ok: false, error: "Couldn't undo the save. Try again." }, 500);
  }
}
