/**
 * A Reddit bookmark's details from its captured post (spec 3, Issue #142).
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
type Bookmark = { id: string; url: string | null; title: string; processing_state: string };
type Post = { reddit_id: string; title: string; subreddit: string | null };

/**
 * Fills a Reddit bookmark that is still waiting for its details ("pending" or
 * "needs details") from its captured post, if there is one. Returns whether it
 * did. A title the owner typed is kept; one made from the address is replaced.
 */
export async function fillFromCapturedPost(db: OwnerDb, bookmarkId: string): Promise<boolean> {
  const found = await db
    .select("bookmarks", "id, url, title, processing_state")
    .eq("id", bookmarkId)
    .maybeSingle();
  if (found.error) throw new Error(`Couldn't read the bookmark: ${found.error.message}`);
  const bookmark = found.data as Bookmark | null;
  if (!bookmark?.url || bookmark.processing_state === "done") return false;
  const link = readRedditLink(bookmark.url);
  if (!link) return false;

  const captured = await db
    .select("reddit_posts", "reddit_id, title, subreddit")
    .eq("bookmark_id", bookmarkId)
    .maybeSingle();
  if (captured.error) throw new Error(`Couldn't read the Reddit post: ${captured.error.message}`);
  const post = captured.data as Post | null;
  const title = post?.title.trim() ?? "";
  if (!post || !title || isGeneralRedditTitle(title)) return false;

  // A share link is found by its post's key from now on, like any other link
  // to that post (Issue #61).
  if (link.kind === "share") {
    const keyed = await db
      .update("bookmarks", {
        normalized_url: normalizeLink(`https://www.reddit.com/comments/${post.reddit_id}/`),
      })
      .eq("id", bookmarkId);
    // 23505: that post is already saved as another bookmark; this one keeps its own key.
    if (keyed.error && keyed.error.code !== "23505") {
      console.error(`Couldn't store the post's key: ${keyed.error.message}`);
    }
  }

  const madeFromAddress = redditDetailsFromAddress(bookmark.url)?.title ?? "";
  const keepTitle = bookmark.title && bookmark.title !== madeFromAddress;
  const filled = await db
    .update("bookmarks", {
      title: keepTitle ? bookmark.title : title,
      ...(post.subreddit ? { site_name: post.subreddit } : {}),
      type: "reddit",
      processing_state: "done",
    })
    .eq("id", bookmarkId)
    .neq("processing_state", "done");
  if (filled.error) throw new Error(`Couldn't store the details: ${filled.error.message}`);
  return true;
}
