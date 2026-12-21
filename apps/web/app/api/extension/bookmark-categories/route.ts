import { extensionAuth, json, readBody, text } from "@/lib/extension/auth";
import { addCategories } from "@/lib/phone/sheet";
import { categoryIdsFrom } from "@/lib/extension/categories";

/**
 * The categories ticked in the popup, for a save Shoebox already has. They
 * are only ever added, never taken away (spec 2.1).
 */
export async function POST(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const id = text(body?.id, 100);
  if (!id) return json({ ok: false, error: "Which bookmark?" }, 400);
  if (!(await addCategories(auth.supabase, id, categoryIdsFrom(body?.categoryIds)))) {
    return json({ ok: false, error: "Couldn't add the categories. Try again." }, 500);
  }
  return json({ ok: true });
}
