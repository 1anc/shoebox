/**
 * A Reddit post's pictures, kept in our own file storage so a deleted post
 * still shows them (spec 3). The device that read the post (the Vivaldi
 * extension now, the phone later) downloads each picture, because Reddit
 * often refuses servers, and sends the bytes here. The file goes to R2
 * (architecture pattern 3) and a media_files row records it, through the
 * owner-scoped helper (pattern 10).
 */
import type { asOwner } from "@shoebox/db/as-owner";
import { storageKey, type FileStore } from "../storage";

type OwnerDb = ReturnType<typeof asOwner>;

/** A post's pictures arrive one request at a time; Vercel takes at most 4.5 MB a request. */
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
/** More pictures than any gallery has (Reddit allows 20); a guard against floods. */
export const MAX_IMAGES_PER_POST = 50;

/** Reddit's own picture hosts: the only places a kept picture may come from. */
const HOSTS = new Set(["i.redd.it", "preview.redd.it", "external-preview.redd.it"]);

export function isRedditImageUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

/**
 * The picture's address without its query: Reddit signs preview links
 * afresh on each visit, so the same picture would otherwise look new every
 * time the post is captured again.
 */
export function imageKey(url: string): string {
  const u = new URL(url);
  return `${u.origin}${u.pathname}`;
}

/** The picture's type from its first bytes; what a sender claims is never trusted. */
export function imageType(bytes: Uint8Array): { mime: string; ext: string } | null {
  const starts = (...b: number[]) => b.every((v, i) => bytes[i] === v);
  if (starts(0xff, 0xd8, 0xff)) return { mime: "image/jpeg", ext: "jpg" };
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
    return { mime: "image/png", ext: "png" };
  if (starts(0x47, 0x49, 0x46, 0x38)) return { mime: "image/gif", ext: "gif" };
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  return null;
}

export type KeptImage =
  { ok: true; position: number; already: boolean } | { ok: false; status: number; reason: string };

/**
 * Keeps one picture of a Reddit post. A picture already kept for this
 * bookmark (the same original address) is left as it is, so capturing a
 * post again never stores it twice.
 */
export async function storeRedditImage(
  db: OwnerDb,
  storage: FileStore,
  bookmarkId: string,
  image: { originalUrl: string; bytes: Uint8Array; width?: number | null; height?: number | null },
): Promise<KeptImage> {
  if (!isRedditImageUrl(image.originalUrl)) {
    return { ok: false, status: 400, reason: "not one of Reddit's picture addresses" };
  }
  if (image.bytes.length === 0 || image.bytes.length > MAX_IMAGE_BYTES) {
    return { ok: false, status: 413, reason: "empty or bigger than 4 MB" };
  }
  const type = imageType(image.bytes);
  if (!type) return { ok: false, status: 415, reason: "not a JPEG, PNG, GIF or WebP picture" };

  // Only for a Reddit post this owner has kept (its capture arrived first).
  const { data: post, error: postError } = await db
    .select("reddit_posts", "id")
    .eq("bookmark_id", bookmarkId)
    .maybeSingle();
  if (postError) throw postError;
  if (!post) return { ok: false, status: 404, reason: "no Reddit post kept for this bookmark" };

  const { data: kept, error: keptError } = await db
    .select("media_files", "original_url, position")
    .eq("bookmark_id", bookmarkId);
  if (keptError) throw keptError;
  const rows = kept as unknown as { original_url: string; position: number }[];
  const original = imageKey(image.originalUrl);
  const same = rows.find((r) => r.original_url === original);
  if (same) return { ok: true, position: same.position, already: true };
  if (rows.length >= MAX_IMAGES_PER_POST) {
    return { ok: false, status: 429, reason: "too many pictures for one post" };
  }

  const position = Math.max(0, ...rows.map((r) => r.position)) + 1;
  const key = storageKey(db.ownerId, "reddit", bookmarkId, `image-${position}.${type.ext}`);
  await storage.put(key, image.bytes, type.mime);
  const dimension = (n: number | null | undefined) =>
    typeof n === "number" && Number.isInteger(n) && n > 0 && n < 100_000 ? n : null;
  const { error } = await db.insert("media_files", {
    bookmark_id: bookmarkId,
    kind: "reddit-image",
    storage_key: key,
    original_url: original,
    position,
    mime_type: type.mime,
    width: dimension(image.width),
    height: dimension(image.height),
    size: image.bytes.length,
  });
  if (error) {
    // Sent twice at the same moment: the other one kept it.
    if (error.code === "23505") return { ok: true, position, already: true };
    throw error;
  }
  return { ok: true, position, already: false };
}
