/**
 * Keeps a Reddit capture (spec 3): the post's details in reddit_posts, the
 * comment tree as a file in R2 (architecture pattern 8), and the links
 * mentioned in mentioned_links. Every capture route ends here: the Vivaldi
 * extension now, the phone later (Phase 2).
 *
 * A later capture of the same post adds what's new and keeps what was there:
 * comments it doesn't show are kept (Reddit only shows some at a time), and a
 * comment since deleted on Reddit keeps its earlier text, marked "removed on
 * Reddit".
 */
import type { asOwner } from "@shoebox/db/as-owner";
import { storageKey, type FileStore } from "../storage";
import { normalizeLink } from "../url";
import {
  isMentionable,
  isRemovedText,
  type MentionedLink,
  type RedditCapture,
  type RedditComment,
  type RedditPostType,
} from "./reddit-page";
import { fillFromCapturedPost } from "./reddit-post-details";

type OwnerDb = ReturnType<typeof asOwner>;

/** The most comments one file keeps (spec 3: the cap starts at 1,000 and can be raised). */
export const MAX_KEPT_COMMENTS = 10_000;
const DAY = 24 * 60 * 60 * 1000;

// Reading a capture sent from a device -------------------------------------------

const str = (value: unknown, max: number): string | null =>
  typeof value === "string" ? value.slice(0, max) : null;
const int = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;
const time = (value: unknown): string | null => {
  const s = str(value, 40);
  return s && Number.isFinite(Date.parse(s)) ? new Date(s).toISOString() : null;
};
const webUrl = (value: unknown): string | null => {
  const s = str(value, 2000);
  return s && /^https?:\/\//i.test(s) ? s : null;
};
const TYPES: RedditPostType[] = ["text", "image", "gallery", "video", "link"];
const ID = /^[a-z0-9_]{1,20}$/i;

/**
 * A capture sent by a device, checked field by field: anything missing or
 * of the wrong kind is left out, and texts are cut to a sensible size.
 * Null when it doesn't describe a post.
 */
export function readCapture(value: unknown): RedditCapture | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const p = (v.post ?? {}) as Record<string, unknown>;
  const redditId = str(p.redditId, 20);
  if (!redditId || !ID.test(redditId)) return null;
  const type = str(p.postType, 10) as RedditPostType | null;

  const comments: RedditComment[] = [];
  const seen = new Set<string>();
  for (const c of Array.isArray(v.comments) ? v.comments.slice(0, MAX_KEPT_COMMENTS) : []) {
    const r = (c ?? {}) as Record<string, unknown>;
    const id = str(r.id, 20);
    if (!id || !ID.test(id) || seen.has(id)) continue;
    seen.add(id);
    const parent = str(r.parent, 20);
    comments.push({
      id,
      parent: parent && ID.test(parent) ? parent : null,
      depth: Math.max(0, Math.min(int(r.depth) ?? 0, 100)),
      author: str(r.author, 100),
      body: str(r.body, 40_000) ?? "",
      score: int(r.score),
      postedAt: time(r.postedAt),
      edited: r.edited === true,
    });
  }

  const links: MentionedLink[] = [];
  for (const l of Array.isArray(v.links) ? v.links.slice(0, 2000) : []) {
    const r = (l ?? {}) as Record<string, unknown>;
    const url = webUrl(r.url);
    if (!url || !isMentionable(url)) continue;
    const commentId = str(r.commentId, 20);
    links.push({
      url,
      commentId: commentId && ID.test(commentId) ? commentId : null,
      text: str(r.text, 300),
    });
  }

  return {
    post: {
      redditId,
      title: str(p.title, 1000) ?? "",
      subreddit: str(p.subreddit, 100),
      author: str(p.author, 100),
      body: str(p.body, 100_000) ?? "",
      postType: type && TYPES.includes(type) ? type : "text",
      linkedUrl: webUrl(p.linkedUrl),
      score: int(p.score),
      commentCount: int(p.commentCount),
      flair: str(p.flair, 200),
      nsfw: p.nsfw === true,
      postedAt: time(p.postedAt),
      images: (Array.isArray(p.images) ? p.images : [])
        .map(webUrl)
        .filter((u): u is string => !!u)
        .slice(0, 100),
    },
    comments,
    links,
  };
}

// Merging with an earlier capture ------------------------------------------------

/** The comment file in R2. */
export type CommentsFile = { version: 1; redditId: string; comments: RedditComment[] };

/**
 * Today's comments, plus the ones only an earlier capture saw. A comment
 * deleted on Reddit since keeps its earlier text, marked removedUpstream.
 */
export function mergeComments(earlier: RedditComment[], now: RedditComment[]): RedditComment[] {
  const before = new Map(earlier.map((c) => [c.id, c]));
  const merged = new Map<string, RedditComment>();
  for (const c of now) {
    const old = before.get(c.id);
    if (old && isRemovedText(c.body) && old.body && !isRemovedText(old.body)) {
      merged.set(c.id, { ...old, removedUpstream: true });
    } else {
      merged.set(c.id, old?.removedUpstream ? { ...c, removedUpstream: true } : c);
    }
  }
  for (const c of earlier) if (!merged.has(c.id)) merged.set(c.id, c);
  return [...merged.values()].slice(0, MAX_KEPT_COMMENTS);
}

/**
 * When to capture the comments again (spec 3): about 1 day and about 7 days
 * after saving, then no more.
 */
export function nextRecapture(savedAt: Date, now: Date): Date | null {
  for (const days of [1, 7]) {
    const at = new Date(savedAt.getTime() + days * DAY);
    if (at.getTime() > now.getTime() + 60 * 60 * 1000) return at;
  }
  return null;
}

// Keeping it ---------------------------------------------------------------------

export type StoreResult = { commentsSaved: number; linksAdded: number };

export async function storeRedditCapture(
  db: OwnerDb,
  storage: FileStore,
  bookmarkId: string,
  capture: RedditCapture,
  capturedBy: "extension" | "phone" | "server",
  now = new Date(),
): Promise<StoreResult> {
  const { data: bookmark, error: bookmarkError } = await db
    .select("bookmarks", "id, saved_at")
    .eq("id", bookmarkId)
    .maybeSingle();
  if (bookmarkError) throw bookmarkError;
  if (!bookmark) throw new Error("No such bookmark");
  const savedAt = new Date((bookmark as unknown as { saved_at: string }).saved_at);

  // The comments: merged with the earlier file, if any.
  const key = storageKey(db.ownerId, "reddit", bookmarkId, "comments.json");
  const earlierFile = await storage.get(key);
  let earlier: RedditComment[] = [];
  if (earlierFile) {
    try {
      const parsed = JSON.parse(new TextDecoder().decode(earlierFile.body)) as CommentsFile;
      if (parsed.redditId === capture.post.redditId) earlier = parsed.comments;
    } catch {
      // An unreadable earlier file is replaced.
    }
  }
  const comments = mergeComments(earlier, capture.comments);
  const file: CommentsFile = { version: 1, redditId: capture.post.redditId, comments };
  await storage.put(key, new TextEncoder().encode(JSON.stringify(file)), "application/json");

  // The post.
  const { post } = capture;
  const row = {
    reddit_id: post.redditId,
    subreddit: post.subreddit,
    author: post.author,
    title: post.title,
    body: post.body,
    post_type: post.postType,
    linked_url: post.linkedUrl,
    score: post.score,
    comment_count: post.commentCount,
    flair: post.flair,
    nsfw: post.nsfw,
    posted_at: post.postedAt,
    comments_key: key,
    comments_saved: comments.length,
    captured_by: capturedBy,
    captured_at: now.toISOString(),
    next_recapture_at: nextRecapture(savedAt, now)?.toISOString() ?? null,
  };
  const { data: existing, error: findError } = await db
    .select("reddit_posts", "id")
    .eq("bookmark_id", bookmarkId)
    .maybeSingle();
  if (findError) throw findError;
  const { error: saveError } = existing
    ? await db.update("reddit_posts", row).eq("bookmark_id", bookmarkId)
    : await db.insert("reddit_posts", { ...row, bookmark_id: bookmarkId });
  if (saveError) throw saveError;

  // The links mentioned: each once per bookmark, where it was first seen.
  const { data: known, error: linksError } = await db
    .select("mentioned_links", "normalized_url")
    .eq("bookmark_id", bookmarkId);
  if (linksError) throw linksError;
  const have = new Set(
    (known as unknown as { normalized_url: string }[]).map((l) => l.normalized_url),
  );
  const fresh = new Map<string, MentionedLink>();
  for (const link of capture.links) {
    const normalized = normalizeLink(link.url);
    if (normalized && !have.has(normalized) && !fresh.has(normalized)) fresh.set(normalized, link);
  }
  if (fresh.size) {
    const { error } = await db.insertMany(
      "mentioned_links",
      [...fresh].map(([normalized, link]) => ({
        bookmark_id: bookmarkId,
        comment_reddit_id: link.commentId,
        url: link.url,
        normalized_url: normalized,
        link_text: link.text,
      })),
    );
    if (error) throw error;
  }
  // A bookmark the server couldn't get details for takes them from the post
  // (Issue #142). The comments are kept either way, so a failure only logs.
  try {
    if (await fillFromCapturedPost(db, bookmarkId)) {
      // Now with its real title, the AI can suggest categories (spec 4.4); it
      // asks only once per bookmark, so a second request is harmless.
      const next = await db.insert("jobs", { type: "suggest_categories", bookmark_id: bookmarkId });
      if (next.error) console.error(`Couldn't queue suggest_categories: ${next.error.message}`);
    }
  } catch (error) {
    console.error(
      `Couldn't fill the details from the post: ${error instanceof Error ? error.message : "unknown"}`,
    );
  }
  return { commentsSaved: comments.length, linksAdded: fresh.size };
}
