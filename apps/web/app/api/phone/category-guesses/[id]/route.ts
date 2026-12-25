import { extensionAuth as bearerAuth, json } from "@/lib/extension/auth";
import { guessesFor } from "@/lib/phone/sheet";

/**
 * The categories that fit a bookmark the phone or the Vivaldi popup just
 * saved (spec 2.1, Issue #137). A call of its own, after the save, so saving
 * never waits for it. `settled` is false while the page is still being read:
 * asking again then may bring more.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await bearerAuth(request);
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false, error: "Which bookmark?" }, 400);
  const answer = await guessesFor(auth.supabase, id);
  if (!answer) return json({ ok: false, error: "Couldn't load suggestions." }, 502);
  const reply = json({ ok: true, ...answer });
  reply.headers.set("Cache-Control", "private, no-store");
  return reply;
}
