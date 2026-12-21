import { extensionAuth, json, readBody, text } from "@/lib/extension/auth";
import { createPhoneCategory, phoneCategories } from "@/lib/phone/sheet";

/**
 * The categories the Vivaldi popup offers (spec 2.2: the same fields as the
 * phone's save sheet). The extension keeps a copy, so the popup shows them at
 * once and never waits for Shoebox.
 */
export async function GET(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const list = await phoneCategories(auth.supabase);
  if (!list) return json({ ok: false, error: "Couldn't load the categories." }, 500);
  return json({ ok: true, ...list });
}

/** "+ Create '(name)'" in the popup (SAVE-9). */
export async function POST(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const made = await createPhoneCategory(
    auth.supabase,
    text(body?.name, 200),
    text(body?.parentId, 100) || null,
  );
  if ("error" in made) return json({ ok: false, error: made.error }, 422);
  return json({ ok: true, id: made.id });
}
