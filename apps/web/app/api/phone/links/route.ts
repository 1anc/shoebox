import { extensionAuth as bearerAuth, json } from "@/lib/extension/auth";
import { linksVersion, phoneLinks } from "@/lib/phone/links";

/**
 * The saved links the phone keeps for "Already saved" (spec 2.1, SAVE-4).
 * The phone sends the version it has (`?have=`); when nothing changed, the
 * answer is only the version, so the list isn't downloaded again. Fetched
 * after each upload and when the app opens, like the categories.
 */
export async function GET(request: Request) {
  const auth = await bearerAuth(request);
  if (!auth.ok) return auth.response;
  const links = await phoneLinks(auth.supabase);
  if (!links) return json({ ok: false, error: "Couldn't load your saved links." }, 500);
  const version = linksVersion(links);
  if (new URL(request.url).searchParams.get("have") === version) {
    return json({ ok: true, version, same: true });
  }
  return json({ ok: true, version, links });
}
