import { MAX_IMAGE_BYTES, storeRedditImage } from "@shoebox/core/enrich/reddit-images";
import { storageFromEnv } from "@shoebox/core/storage";
import { asOwner } from "@shoebox/db/as-owner";
import { extensionAuth, json } from "@/lib/extension/auth";
import { createAdmin } from "@/lib/jobs/admin";

/**
 * One picture of a saved Reddit post (spec 3), downloaded by the extension
 * from the open tab's browser and sent as raw bytes: ?id=<bookmark>&url=<where
 * Reddit shows it>&w=&h=. Sent after the post's comments, one at a time.
 *
 * The bookmark is checked with the person's own sign-in first; the picture
 * is then kept through the owner-scoped helper (pattern 10).
 */
export async function POST(request: Request) {
  const auth = await extensionAuth(request);
  if (!auth.ok) return auth.response;
  const params = new URL(request.url).searchParams;
  const bookmarkId = (params.get("id") ?? "").slice(0, 100);
  const originalUrl = (params.get("url") ?? "").slice(0, 2000);
  // Only reasons and counts are logged, never addresses.
  const refuse = (status: number, error: string, reason: string) => {
    console.warn(`Reddit picture refused: ${reason}`);
    return json({ ok: false, error }, status);
  };
  if (!bookmarkId || !originalUrl) return refuse(400, "Which picture?", "nothing named");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES) {
    return refuse(413, "That picture is too big to keep.", "bigger than 4 MB");
  }

  const { data: bookmark } = await auth.supabase
    .from("bookmarks")
    .select("id")
    .eq("id", bookmarkId)
    .maybeSingle();
  if (!bookmark) return refuse(404, "That bookmark isn't there.", "bookmark not found");

  const admin = createAdmin();
  const storage = storageFromEnv(process.env);
  if (!admin || !storage) {
    return json({ ok: false, error: "Pictures can't be kept on this copy of Shoebox." }, 503);
  }
  const size = (name: string) => {
    const n = Number(params.get(name));
    return Number.isFinite(n) ? n : null;
  };
  try {
    const bytes = new Uint8Array(await request.arrayBuffer());
    const kept = await storeRedditImage(asOwner(admin, auth.userId), storage, bookmarkId, {
      originalUrl,
      bytes,
      width: size("w"),
      height: size("h"),
    });
    if (!kept.ok) return refuse(kept.status, "That picture can't be kept.", kept.reason);
    if (!kept.already) console.info(`Reddit picture kept: number ${kept.position}`);
    return json(kept);
  } catch (error) {
    console.error("Couldn't keep the Reddit picture", error);
    return json({ ok: false, error: "Couldn't keep the picture. Try again." }, 500);
  }
}
