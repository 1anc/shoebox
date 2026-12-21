import { describe, expect, it, vi } from "vitest";
import {
  imageKey,
  imageType,
  isRedditImageUrl,
  MAX_IMAGE_BYTES,
  storeRedditImage,
} from "../src/enrich/reddit-images";
import type { FileStore } from "../src/storage";
import { fakeOwnerDb, type Tables } from "./helpers/fake-owner-db";

const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");

function memoryStorage() {
  const files = new Map<string, { body: Uint8Array; contentType: string }>();
  const storage: FileStore = {
    put: vi.fn(async (key, body, contentType) => void files.set(key, { body, contentType })),
    get: async () => null,
    remove: async () => {},
    signedUrl: async (key) => `https://files.example/${key}`,
  };
  return { storage, files };
}

const withPost = (): Tables => ({ reddit_posts: [{ bookmark_id: "bm-1", owner_id: "owner" }] });

describe("a Reddit post's pictures (spec 3)", () => {
  it("only come from Reddit's own picture addresses", () => {
    expect(isRedditImageUrl("https://i.redd.it/loaf.jpg")).toBe(true);
    expect(isRedditImageUrl("https://preview.redd.it/loaf.jpg?width=640&s=abc")).toBe(true);
    expect(isRedditImageUrl("http://i.redd.it/loaf.jpg")).toBe(false);
    expect(isRedditImageUrl("https://example.com/loaf.jpg")).toBe(false);
    expect(isRedditImageUrl("https://i.redd.it.evil.example/loaf.jpg")).toBe(false);
    expect(isRedditImageUrl("not a link")).toBe(false);
  });

  it("are recognised by their first bytes, never by what the sender says", () => {
    expect(imageType(jpeg)).toEqual({ mime: "image/jpeg", ext: "jpg" });
    expect(imageType(png)).toEqual({ mime: "image/png", ext: "png" });
    expect(imageType(webp)).toEqual({ mime: "image/webp", ext: "webp" });
    expect(imageType(new TextEncoder().encode("<svg onload=x>"))).toBeNull();
  });

  it("are the same picture whatever Reddit's signature on the link", () => {
    expect(imageKey("https://preview.redd.it/loaf.jpg?width=640&s=abc")).toBe(
      imageKey("https://preview.redd.it/loaf.jpg?width=640&s=def"),
    );
  });

  it("are kept in order, each once, in the owner's Reddit folder", async () => {
    const tables = withPost();
    const { storage, files } = memoryStorage();
    const db = fakeOwnerDb(tables);
    const first = await storeRedditImage(db, storage, "bm-1", {
      originalUrl: "https://i.redd.it/loaf.jpg",
      bytes: jpeg,
      width: 640,
      height: 480,
    });
    const second = await storeRedditImage(db, storage, "bm-1", {
      originalUrl: "https://preview.redd.it/crumb.png?s=1",
      bytes: png,
    });
    const again = await storeRedditImage(db, storage, "bm-1", {
      originalUrl: "https://preview.redd.it/crumb.png?s=2",
      bytes: png,
    });
    expect([first, second, again]).toEqual([
      { ok: true, position: 1, already: false },
      { ok: true, position: 2, already: false },
      { ok: true, position: 2, already: true },
    ]);
    expect([...files.keys()]).toEqual([
      "owner/reddit/bm-1/image-1.jpg",
      "owner/reddit/bm-1/image-2.png",
    ]);
    expect(tables.media_files).toMatchObject([
      { original_url: "https://i.redd.it/loaf.jpg", mime_type: "image/jpeg", width: 640, size: 7 },
      { original_url: "https://preview.redd.it/crumb.png", mime_type: "image/png", width: null },
    ]);
  });

  it("are refused when they aren't pictures, are too big, or the post wasn't kept", async () => {
    const { storage, files } = memoryStorage();
    const url = "https://i.redd.it/loaf.jpg";
    const refuse = async (tables: Tables, bytes: Uint8Array, originalUrl = url) =>
      storeRedditImage(fakeOwnerDb(tables), storage, "bm-1", { originalUrl, bytes });
    expect(await refuse(withPost(), new TextEncoder().encode("<html>"))).toMatchObject({
      ok: false,
      status: 415,
    });
    expect(await refuse(withPost(), new Uint8Array(MAX_IMAGE_BYTES + 1))).toMatchObject({
      ok: false,
      status: 413,
    });
    expect(await refuse({}, jpeg)).toMatchObject({ ok: false, status: 404 });
    expect(await refuse(withPost(), jpeg, "https://example.com/a.jpg")).toMatchObject({
      ok: false,
      status: 400,
    });
    expect(files.size).toBe(0);
  });
});
