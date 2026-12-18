import { extensionAuth, json, readBody, text } from "@/lib/extension/auth";

/**
 * The popup's Cancel (×) (spec 2.1, SAVE-6): takes back a save the popup
 * just made. It goes to Trash, like any removal (product rule 3). Only the
 * save this popup made can be taken back: a page saved before stays as it was.
 */
export async function POST(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const id = text(body?.id, 100);
  const clientSaveId = text(body?.clientSaveId, 100);
  if (!id || !clientSaveId) return json({ ok: false, error: "Which save?" }, 400);
  const { data, error } = await auth.supabase
    .from("bookmarks")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id)
    .eq("client_save_id", clientSaveId)
    .is("deleted_at", null)
    .select("id");
  if (error) return json({ ok: false, error: "Couldn't take the save back. Try again." }, 500);
  if (!data.length) return json({ ok: false, error: "That save isn't there any more." }, 404);
  return json({ ok: true });
}
