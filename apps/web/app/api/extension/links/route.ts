import { extensionAuth, json } from "@/lib/extension/auth";

/** Supabase hands out at most 1,000 rows per request. */
const PAGE = 1000;

/**
 * Every link in the library, in its duplicate-spotting form, for the
 * toolbar badge (spec 2.2, EXT-2). The extension keeps this list and checks
 * pages against it itself, so the pages the owner visits are never sent here.
 */
export async function GET(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const links: string[] = [];
  const needsDetails: string[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await auth.supabase
      .from("bookmarks")
      .select("normalized_url, processing_state")
      .is("deleted_at", null)
      .neq("normalized_url", "")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) return json({ error: "Couldn't load your saved links." }, 500);
    for (const row of data) {
      links.push(row.normalized_url);
      if (row.processing_state === "needs_details") needsDetails.push(row.normalized_url);
    }
    if (data.length < PAGE) break;
  }
  return json({ links, needsDetails });
}
