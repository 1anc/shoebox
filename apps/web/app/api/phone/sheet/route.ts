import { extensionAuth as bearerAuth, json, readBody, text } from "@/lib/extension/auth";
import { applySheet } from "@/lib/phone/sheet";

/**
 * What the owner picked on the phone's save sheet (spec 2.1): categories to add
 * and the "What caught your eye?" text, for a save the phone already sent.
 * `savedOn` is the phone's date, for the dated line under a repeat save's note.
 */
export async function POST(request: Request) {
  const auth = await bearerAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const clientSaveId = text(body?.clientSaveId, 100);
  if (!clientSaveId) return json({ ok: false, error: "Which save?" }, 400);
  const ids = Array.isArray(body?.categoryIds) ? body.categoryIds : [];
  const categoryIds = ids
    .filter((id): id is string => typeof id === "string" && id.length <= 100)
    .slice(0, 50);
  const result = await applySheet(
    auth.supabase,
    clientSaveId,
    categoryIds,
    text(body?.note, 20000),
    text(body?.savedOn, 40),
  );
  if (!result.ok) return json({ ok: false, error: result.error }, result.status);
  return json({ ok: true, id: result.id });
}
