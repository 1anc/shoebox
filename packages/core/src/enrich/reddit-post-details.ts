/**
 * A Reddit bookmark's details from its captured post (spec 3, DET-1, Issue #142).
 *
 * Reddit often refuses Shoebox's server, and always refuses it share links
 * (`/r/<sub>/s/<code>`), so the server's details job can leave a Reddit
 * bookmark "needs details". The phone or Vivaldi then reads the post itself,
 * and the capture (kept in reddit_posts) has its real title, subreddit and id.
 * This fills the bookmark from it. It runs both when a capture is kept and in
 * the details job, so it works whichever finishes first.
 */
import type { asOwner } from "@shoebox/db/as-owner";
import { normalizeLink } from "../url";
import { isGeneralRedditTitle, readRedditLink, redditDetailsFromAddress } from "./reddit";

type OwnerDb = ReturnType<typeof asOwner>;
type Bookmark = {
  id: string;
  url: string | null;
  title: string;
  processing_state: string;
  deleted_at: string | null;
};
type Post = { reddit_id: string; title: string; subreddit: string | null };

/** The longest title kept from a capture, like a title read from a page. */
const TITLE_MAX = 300;
/** A Reddit post id as Reddit writes it (base 36). */
const POST_ID = /^[a-z0-9]{3,12}$/i;
/** "r/Sourdough" or "u/name", as the reader writes it. */
const COMMUNITY = /^(r|u)\/[A-Za-z0-9_-]{1,21}$/;

/** A captured title, made safe to show in a list: one line, no control characters, not too long. */
export function cleanTitle(title: string): string {
  return title
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TITLE_MAX);
}

/** The words of a title, for comparing a title made from an address with the real one. */
function words(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Whether the bookmark's current title is a stand-in the captured title should
 * replace: none, the address itself, Reddit's general title, or one made from
 * the address's words (whichever address the server followed). Anything else
 * is taken to be the owner's and kept.
 */
export function isStandInTitle(current: string, url: string, captured: string): boolean {
  const t = current.trim();
  if (!t || t === url || isGeneralRedditTitle(t)) return true;
  if (t === redditDetailsFromAddress(url)?.title) return true;
  const made = words(t);
  return made.length > 0 && words(captured).startsWith(made);
}

/** The subreddit in a share link (`/r/<sub>/s/<code>`), as "r/<sub>", or null (redd.it links have none). */
function shareCommunity(url: string): string | null {
  try {
    const parts = new URL(url).pathname.split("/").filter(Boolean);
    return parts[0] === "r" && parts[2] === "s" && parts[1] ? `r/${parts[1]}` : null;
  } catch {
    return null;
  }
}

/**
 * Fills a Reddit bookmark that is still waiting for its details ("pending" or
 * "needs details", not in Trash) from its captured post, if there is one.
 * Returns whether it filled it. A share link also takes its post's key, but
 * only when the capture plainly is that post: a well-formed id and, where the
 * share link names one, the same subreddit.
 */
export async function fillFromCapturedPost(db: OwnerDb, bookmarkId: string): Promise<boolean> {
  const found = await db
    .select("bookmarks", "id, url, title, processing_state, deleted_at")
    .eq("id", bookmarkId)
    .maybeSingle();
  if (found.error) throw new Error(`Couldn't read the bookmark: ${found.error.message}`);
  const bookmark = found.data as Bookmark | null;
  if (!bookmark?.url || bookmark.deleted_at || bookmark.processing_state === "done") return false;
  const link = readRedditLink(bookmark.url);
  if (!link || link.kind === "other") return false;

  const captured = await db
    .select("reddit_posts", "reddit_id, title, subreddit")
    .eq("bookmark_id", bookmarkId)
    .maybeSingle();
  if (captured.error) throw new Error(`Couldn't read the Reddit post: ${captured.error.message}`);
  const post = captured.data as Post | null;
  const title = cleanTitle(post?.title ?? "");
  if (!post || !title || isGeneralRedditTitle(title)) return false;

  const community = post.subreddit && COMMUNITY.test(post.subreddit) ? post.subreddit : null;
  const named = shareCommunity(bookmark.url);
  const rekey =
    link.kind === "share" &&
    POST_ID.test(post.reddit_id) &&
    (!named || named.toLowerCase() === community?.toLowerCase());

  const patch = {
    title: isStandInTitle(bookmark.title, bookmark.url, title) ? title : bookmark.title,
    ...(community ? { site_name: community } : {}),
    type: "reddit" as const,
    processing_state: "done" as const,
  };
  // Only if nobody changed it meanwhile: not marked done, and the title not edited.
  const fill = (extra: { normalized_url?: string }) =>
    db
      .update("bookmarks", { ...patch, ...extra })
      .eq("id", bookmarkId)
      .eq("title", bookmark.title)
      .neq("processing_state", "done");
  let filled = rekey
    ? await fill({
        normalized_url: normalizeLink(`https://www.reddit.com/comments/${post.reddit_id}/`),
      })
    : await fill({});
  // 23505: that post is already saved as another bookmark; this one keeps its own key.
  if (filled.error?.code === "23505") filled = await fill({});
  if (filled.error) throw new Error(`Couldn't store the details: ${filled.error.message}`);
  return true;
}
