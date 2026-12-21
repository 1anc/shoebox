import { readRedditLink } from "@shoebox/core/enrich/reddit";
import { readCapture, storeRedditCapture } from "@shoebox/core/enrich/reddit-store";
import { storageFromEnv } from "@shoebox/core/storage";
import { asOwner } from "@shoebox/db/as-owner";
import { extensionAuth, json, readBody, text } from "@/lib/extension/auth";
import { createAdmin } from "@/lib/jobs/admin";

/**
 * Whether a capture of post `postId` belongs to the bookmark linking to
 * `bookmarkUrl`. A share link (`reddit.com/r/…/s/…`, `redd.it`) can't be
 * checked from its address: the reader opened it and Reddit sent it on to
 * the post, so it's taken as that post.
 */
export function captureFitsBookmark(bookmarkUrl: string, postId: string): boolean | "not-reddit" {
  const link = readRedditLink(bookmarkUrl);
  if (link?.kind === "share") return true;
  if (link?.kind !== "post") return "not-reddit";
  return link.postId.toLowerCase() === postId.toLowerCase();
}

/**
 * A Reddit post and its comments, read where Reddit's page was open: the
 * Vivaldi extension's tab (spec 3, capture route 1) or the phone's hidden
 * browser (route 2). Sent after the page's save.
 *
 * The person is checked first with their own sign-in: the bookmark must be
 * theirs, and the capture must be the post the bookmark links to. Only then
 * does the server keep it, through the owner-scoped helper (pattern 10),
 * because the comment file goes to R2 and the Reddit tables are server-written.
 */
export async function keepRedditCapture(
  request: Request,
  capturedBy: "extension" | "phone",
): Promise<Response> {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const bookmarkId = text(body?.id, 100);
  const problem = text(body?.problem, 40);
  const capture = readCapture(body?.capture);
  // Only reasons and counts are logged, never titles or comment text. The
  // extension's lines read as before; the phone's say "(phone)".
  const from = capturedBy === "phone" ? " (phone)" : "";
  const refuse = (status: number, error: string, reason: string) => {
    console.warn(`Reddit capture refused${from}: ${reason}`);
    return json({ ok: false, error }, status);
  };
  if (!bookmarkId || (!capture && !problem)) {
    return refuse(400, "No Reddit post was sent.", "nothing readable was sent");
  }

  const { data: bookmark } = await auth.supabase
    .from("bookmarks")
    .select("id, url")
    .eq("id", bookmarkId)
    .maybeSingle();
  if (!bookmark) return refuse(404, "That bookmark isn't there.", "bookmark not found");
  // The page couldn't be read: noted, so a failure is never silent.
  if (!capture) {
    console.warn(`Reddit capture problem from the ${capturedBy}: ${problem}`);
    return json({ ok: true, commentsSaved: 0, linksAdded: 0 });
  }
  const fits = captureFitsBookmark(bookmark.url, capture.post.redditId);
  if (fits !== true) {
    return refuse(
      400,
      "That isn't the post this bookmark links to.",
      fits === false ? "post id differs from the bookmark's" : "bookmark isn't a Reddit post",
    );
  }

  const admin = createAdmin();
  const storage = storageFromEnv(process.env);
  if (!admin || !storage) {
    return json({ ok: false, error: "Reddit capture isn't set up on this copy of Shoebox." }, 503);
  }
  try {
    const stored = await storeRedditCapture(
      asOwner(admin, auth.userId),
      storage,
      bookmarkId,
      capture,
      capturedBy,
    );
    // Counts only, so the owner and Claude can see how much of a thread was
    // kept compared with what Reddit says it has. No titles or text.
    console.info(
      `Reddit capture kept${from}: ${stored.commentsSaved} comments saved in total, ` +
        `${capture.comments.length} sent this time, Reddit shows ${capture.post.commentCount ?? "?"}, ` +
        `${stored.linksAdded} new links`,
    );
    return json({ ok: true, ...stored });
  } catch (error) {
    console.error("Couldn't keep the Reddit capture", error);
    return json({ ok: false, error: "Couldn't keep the comments. Try again." }, 500);
  }
}

/**
 * The address the phone opens to read a just-saved Reddit post, or null when
 * the save isn't one. A share link is opened as it is: Reddit sends the
 * hidden browser on to the post.
 */
export function redditAddressToRead(url: string): string | null {
  const link = readRedditLink(url);
  if (link?.kind === "post") return `https://www.reddit.com/comments/${link.postId}/`;
  if (link?.kind === "share") return url;
  return null;
}
