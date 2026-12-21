import { newItemFromPage } from "@shoebox/core/capture";
import { saveItem } from "@/lib/capture/save";
import { extensionAuth, json, readBody, text } from "@/lib/extension/auth";
import { categoryIdsFrom } from "@/lib/extension/categories";
import { addCategories, categoriesOf } from "@/lib/phone/sheet";

/**
 * The extension saves a page or a link (spec 2.2, EXT-1). The bookmark is
 * written at once; details are fetched in the background. A note, if sent,
 * is added below any earlier note of an already-saved page, and categories,
 * if sent, are added (never taken away).
 */
export async function POST(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const clientSaveId = text(body?.clientSaveId, 100);
  const item = newItemFromPage(text(body?.url), text(body?.title, 1000));
  if (!item || !clientSaveId) return json({ ok: false, error: "This page can't be saved." }, 400);
  // A save that waited for a connection brings the note typed in the popup.
  item.note = text(body?.note, 20_000).trim();
  const result = await saveItem(auth.supabase, item, "extension", clientSaveId);
  if (!result.ok) return json(result, 500);
  // ...and the categories ticked in the popup.
  await addCategories(auth.supabase, result.id, categoryIdsFrom(body?.categoryIds));
  // The popup's "Already saved" banner shows when it was first saved.
  const saved = await auth.supabase
    .from("bookmarks")
    .select("saved_at, note")
    .eq("id", result.id)
    .maybeSingle();
  return json({
    ...result,
    normalizedUrl: item.normalized_url,
    savedAt: saved.data?.saved_at ?? null,
    note: result.already ? (saved.data?.note ?? "") : "",
    // An already-saved page's categories start ticked in the popup (SAVE-4).
    categoryIds: result.already ? await categoriesOf(auth.supabase, result.id) : [],
  });
}
