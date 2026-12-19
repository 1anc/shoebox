import { readRedditLink } from "@shoebox/core/enrich/reddit";
import { readCapture, storeRedditCapture } from "@shoebox/core/enrich/reddit-store";
import { storageFromEnv } from "@shoebox/core/storage";
import { asOwner } from "@shoebox/db/as-owner";
import { extensionAuth, json, readBody, text } from "@/lib/extension/auth";
import { createAdmin } from "@/lib/jobs/admin";

/**
 * A Reddit post and its comments, read by the extension from the open tab
 * (spec 3, capture route 1). The extension sends it after saving the page.
 *
 * The person is checked first with their own sign-in: the bookmark must be
 * theirs, and the capture must be the post the bookmark links to. Only then
 * does the server keep it, through the owner-scoped helper (pattern 10),
 * because the comment file goes to R2 and the Reddit tables are server-written.
 */
export async function POST(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const body = await readBody(request);
  const bookmarkId = text(body?.id, 100);
  const problem = text(body?.problem, 40);
  const capture = readCapture(body?.capture);
  // Only reasons and counts are logged, never titles or comment text.
  const refuse = (status: number, error: string, reason: string) => {
    console.warn(`Reddit capture refused: ${reason}`);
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
  // The extension couldn't read the tab: noted, so a failure is never silent.
  if (!capture) {
    console.warn(`Reddit capture problem from the extension: ${problem}`);
    return json({ ok: true, commentsSaved: 0, linksAdded: 0 });
  }
  const link = readRedditLink(bookmark.url);
  if (link?.kind !== "post" || link.postId.toLowerCase() !== capture.post.redditId.toLowerCase()) {
    return refuse(
      400,
      "That isn't the post this bookmark links to.",
      link?.kind === "post"
        ? "post id differs from the bookmark's"
        : "bookmark isn't a Reddit post",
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
      "extension",
    );
    // Counts only, so the owner and Claude can see how much of a thread was
    // kept compared with what Reddit says it has. No titles or text.
    console.info(
      `Reddit capture kept: ${stored.commentsSaved} comments saved in total, ` +
        `${capture.comments.length} sent this time, Reddit shows ${capture.post.commentCount ?? "?"}, ` +
        `${stored.linksAdded} new links`,
    );
    return json({ ok: true, ...stored });
  } catch (error) {
    console.error("Couldn't keep the Reddit capture", error);
    return json({ ok: false, error: "Couldn't keep the comments. Try again." }, 500);
  }
}
