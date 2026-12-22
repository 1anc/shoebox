import { fetchDetailsJob } from "@shoebox/core/enrich/fetch-details-job";
import { fetchPage, type FetchedPage } from "@shoebox/core/enrich/fetch-page";
import { normalizeLink } from "@shoebox/core/url";
import { asOwner } from "@shoebox/db/as-owner";
import { extensionAuth, json } from "@/lib/extension/auth";
import { createAdmin } from "@/lib/jobs/admin";

/** The most of a page the extension sends: enough for its head and its text. */
const MAX_PAGE_CHARS = 2_000_000;

type Body = { url?: unknown; startUrl?: unknown; html?: unknown; contentType?: unknown };

/**
 * Auto-fill (spec 2.2, 2.3, DET-1): a "needs details" bookmark was opened in
 * Vivaldi, and the extension sends the page as the browser shows it. The
 * details are read from it exactly as the fetch_details job reads a page it
 * fetched itself, so a bookmark fixed here looks the same as one fixed by a
 * retry. Only bookmarks that need details are touched; any other page is
 * refused and nothing is kept.
 */
export async function POST(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  // Only reasons are logged, never addresses.
  const refuse = (status: number, error: string, reason: string) => {
    console.warn(`Auto-fill refused: ${reason}`);
    return json({ ok: false, error }, status);
  };
  const body = (await request.json().catch(() => null)) as Body | null;
  const url = typeof body?.url === "string" ? body.url.slice(0, 4000) : "";
  const html = typeof body?.html === "string" ? body.html.slice(0, MAX_PAGE_CHARS) : "";
  const contentType =
    typeof body?.contentType === "string" ? body.contentType.slice(0, 200) : "text/html";
  if (!url || !html) return refuse(400, "Which page?", "nothing sent");

  // Where the tab started, before a redirect: a Reddit share link is saved
  // under its own address, not the post's (Issue #123).
  const startUrl = typeof body?.startUrl === "string" ? body.startUrl.slice(0, 4000) : "";
  const keys = [...new Set([startUrl, url].filter(Boolean).map((link) => normalizeLink(link)))];
  const { data: bookmark } = await auth.supabase
    .from("bookmarks")
    .select("id")
    .in("normalized_url", keys)
    .eq("processing_state", "needs_details")
    .is("deleted_at", null)
    .limit(1)
    .maybeSingle();
  if (!bookmark) return refuse(404, "That page doesn't need details.", "no bookmark needs it");

  const admin = createAdmin();
  if (!admin)
    return json({ ok: false, error: "Auto-fill can't run on this copy of Shoebox." }, 503);

  // The open tab's page stands in for fetching it; anything else the job
  // asks for (an oEmbed answer, say) is fetched as usual.
  const fetcher: typeof fetchPage = async (link, options) =>
    keys.includes(normalizeLink(link))
      ? ({ finalUrl: url, status: 200, contentType, html } satisfies FetchedPage)
      : fetchPage(link, options);
  try {
    await fetchDetailsJob(asOwner(admin, auth.userId), bookmark.id, fetcher);
    console.info("Auto-fill kept the details of a bookmark");
    return json({ ok: true, id: bookmark.id });
  } catch (error) {
    console.error("Couldn't fill in the details", error);
    return json({ ok: false, error: "Couldn't fill in the details. Try again." }, 500);
  }
}
