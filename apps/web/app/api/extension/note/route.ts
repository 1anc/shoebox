import { mergeNote } from "@shoebox/core/capture";
import { extensionAuth, json, readBody, text } from "@/lib/extension/auth";

/**
 * The popup's "What caught your eye?" box (spec 2.1 and 2.2). The text is
 * added below any earlier note, never replacing it.
 */
export async function POST(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const id = text(body?.id, 100);
  const added = text(body?.note, 20_000);
  if (!id) return json({ ok: false, error: "Which bookmark?" }, 400);
  const existing = await auth.supabase
    .from("bookmarks")
    .select("note")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!existing.data) return json({ ok: false, error: "That bookmark isn't there any more." }, 404);
  const note = mergeNote(existing.data.note, added);
  if (note === null) return json({ ok: true, noteAdded: false });
  const updated = await auth.supabase.from("bookmarks").update({ note }).eq("id", id);
  if (updated.error) {
    return json({ ok: false, error: "The note couldn't be added. Try again." }, 500);
  }
  return json({ ok: true, noteAdded: true });
}
