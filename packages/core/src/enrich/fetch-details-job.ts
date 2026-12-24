/**
 * The fetch_details job (spec 2.3): reads the page and fills in the
 * bookmark's title, description, site and type. Runs in the background
 * through the owner-scoped helper, never as an admin query.
 */
import type { asOwner } from "@shoebox/db/as-owner";
import type { Row } from "@shoebox/db";
import { detailsFromOembed, extractDetails, oembedAddress, type PageDetails } from "./details";
import { fetchPage } from "./fetch-page";
import { wantsReaderText } from "./read-page-job";
import { normalizeLink } from "../url";
import { readRedditLink, redditDetails } from "./reddit";
import { fillFromCapturedPost } from "./reddit-post-details";

type OwnerDb = ReturnType<typeof asOwner>;
type Saved = Pick<Row<"bookmarks">, "id" | "url" | "title" | "description" | "type">;

export async function fetchDetailsJob(
  db: OwnerDb,
  bookmarkId: string,
  fetcher: typeof fetchPage = fetchPage,
): Promise<void> {
  const { data, error } = await db
    .select("bookmarks", "id, url, title, description, type")
    .eq("id", bookmarkId)
    .maybeSingle();
  if (error) throw new Error(`Couldn't read the bookmark: ${error.message}`);
  const bookmark = data as Saved | null;
  // Deleted meanwhile, or a text note: nothing to fetch.
  if (!bookmark?.url) return;

  if (readRedditLink(bookmark.url)) {
    const found = await redditDetails(bookmark.url, fetcher);
    // Reddit refused the server, but the phone or Vivaldi may already have read
    // the post (Issue #142): its title beats one made from the address.
    if (!found.complete && (await fillFromCapturedPost(db, bookmarkId))) {
      await queueSuggestions(db, bookmarkId);
      return;
    }
    await storeRedditDetails(db, bookmark, found);
    // Even a title made from the address is enough for suggestions. With no
    // title at all (a share link Reddit refused), they wait for the post the
    // phone or Vivaldi reads, which asks for them once it fills the title.
    if (found.complete || bookmark.title || found.details?.title)
      await queueSuggestions(db, bookmarkId);
    return;
  }

  const oembed = oembedAddress(bookmark.url);
  const page = await fetcher(oembed ?? bookmark.url);
  if (page.status >= 400) throw new Error(`The site answered ${page.status}`);
  const details = oembed
    ? detailsFromOembed(page.html, bookmark.url)
    : extractDetails(page.html, page.finalUrl, page.contentType);

  const update = await db
    .update("bookmarks", {
      // Never overwrite what the owner typed themselves.
      title: bookmark.title || details.title,
      description: bookmark.description || details.description,
      site_name: details.siteName,
      // The first guess at saving only knew the address; the page knows better.
      type: bookmark.type === "other" ? details.type : bookmark.type,
      processing_state: "done",
    })
    .eq("id", bookmarkId);
  if (update.error) throw new Error(`Couldn't store the details: ${update.error.message}`);

  // An article page also gets its Reader text, as a job of its own, so a
  // slow or failing read never holds up the title (spec 6.1).
  if (!oembed && wantsReaderText(page.finalUrl, page.contentType)) {
    const job = await db.insert("jobs", { type: "read_page", bookmark_id: bookmarkId });
    if (job.error) throw new Error(`Couldn't queue the Reader text: ${job.error.message}`);
  }

  await queueSuggestions(db, bookmarkId);
}

/**
 * With the details in, AI can suggest categories (spec 4.4). They wait in
 * Review; a missing job only means no suggestions for this bookmark. That
 * job queues the AI tags when it's done (spec 4.3).
 */
async function queueSuggestions(db: OwnerDb, bookmarkId: string): Promise<void> {
  const next = await db.insert("jobs", { type: "suggest_categories", bookmark_id: bookmarkId });
  if (next.error) console.error(`Couldn't queue suggest_categories: ${next.error.message}`);
}

/**
 * Reddit: the server tries once and never throws, so the job isn't retried
 * (spec 3, route 3). A title from Reddit itself marks the details done. A
 * title made from the address, or none, marks the bookmark "needs details",
 * for the phone or Vivaldi to fill in later.
 */
async function storeRedditDetails(
  db: OwnerDb,
  bookmark: Saved,
  found: { details: PageDetails | null; complete: boolean; finalUrl: string },
): Promise<void> {
  const { details, complete } = found;
  // A share link (/r/x/s/…) only shows its post once followed: from now on it
  // is found by the post's key, like any other link to that post (Issue #61).
  if (readRedditLink(bookmark.url)?.kind === "share") {
    const key = normalizeLink(found.finalUrl);
    if (key.startsWith("reddit.com/comments/")) {
      const keyed = await db.update("bookmarks", { normalized_url: key }).eq("id", bookmark.id);
      // 23505: that post is already saved as another bookmark; this one keeps its own key.
      if (keyed.error && keyed.error.code !== "23505") {
        console.error(`Couldn't store the post's key: ${keyed.error.message}`);
      }
    }
  }
  let update = db
    .update("bookmarks", {
      title: bookmark.title || details?.title || "",
      description: bookmark.description || details?.description || "",
      ...(details ? { site_name: details.siteName } : {}),
      type: "reddit",
      processing_state: complete ? "done" : "needs_details",
    })
    .eq("id", bookmark.id);
  // A capture that arrived meanwhile may have filled it (Issue #142): an
  // incomplete answer never undoes that.
  if (!complete) update = update.neq("processing_state", "done");
  const { error: updateError } = await update;
  if (updateError) throw new Error(`Couldn't store the details: ${updateError.message}`);
}
