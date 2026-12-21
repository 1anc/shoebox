import { newItemFromShare } from "@shoebox/core/capture";
import { saveItem } from "@/lib/capture/save";
import { redditAddressToRead } from "@/lib/reddit/keep-capture";
import { extensionAuth as bearerAuth, json, readBody, text } from "@/lib/extension/auth";

/**
 * The Android app sends a save it already kept on the phone (spec 2.1). The
 * phone made `clientSaveId`, so a save sent twice after a lost connection is
 * kept once (SAVE-10). Details are fetched in the background.
 */
export async function POST(request: Request) {
  const auth = await bearerAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const clientSaveId = text(body?.clientSaveId, 100);
  const item = newItemFromShare(text(body?.text, 20000), text(body?.subject, 1000));
  if (!clientSaveId) return json({ ok: false, error: "Which save?" }, 400);
  // Nothing worth saving (an empty share): the phone drops it from its queue.
  if (!item) return json({ ok: false, error: "There was nothing to save.", drop: true }, 422);
  const result = await saveItem(auth.supabase, item, "android", clientSaveId);
  if (!result.ok) return json(result, 500);
  // A Reddit post's comments are read by the phone next (spec 3, capture route 2).
  const redditUrl = item.type === "note" ? null : redditAddressToRead(item.url);
  return json(redditUrl ? { ...result, redditUrl } : result);
}
