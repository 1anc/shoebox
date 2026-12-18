import { extensionAuth as bearerAuth, json, readBody, text } from "@/lib/extension/auth";
import { createPhoneCategory, phoneCategories } from "@/lib/phone/sheet";

/**
 * The categories the phone keeps for its save sheet (spec 2.1), so searching
 * there is instant and works offline. The phone fetches them again after
 * each upload and when the app opens.
 */
export async function GET(request: Request) {
  const auth = await bearerAuth(request);
  if (!auth.ok) return auth.response;
  const list = await phoneCategories(auth.supabase);
  if (!list) return json({ ok: false, error: "Couldn't load the categories." }, 500);
  return json({ ok: true, ...list });
}

/** "+ Create '(name)'" on the save sheet (SAVE-9). */
export async function POST(request: Request) {
  const auth = await bearerAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const name = text(body?.name, 200);
  const parentId = text(body?.parentId, 100) || null;
  const made = await createPhoneCategory(auth.supabase, name, parentId);
  if ("error" in made) return json({ ok: false, error: made.error }, 422);
  return json({ ok: true, id: made.id });
}
