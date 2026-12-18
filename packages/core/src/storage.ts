/**
 * The one file-storage helper (architecture pattern 3). Every R2 read and
 * write goes through here, and every key comes from storageKey().
 *
 * R2 speaks Amazon S3's language. Requests are signed (AWS Signature
 * Version 4) by the small aws4fetch library, which the owner approved on
 * 2026-12-15; the tests check it against Amazon's published examples.
 */
import { AwsClient } from "aws4fetch";

/** What a file is for; the second part of its key. */
export type StorageArea = "snapshots" | "reader" | "reddit";

/** "<owner>/<area>/<bookmark>/<name>": every file sits under its owner. */
export function storageKey(
  ownerId: string,
  area: StorageArea,
  bookmarkId: string,
  name: string,
): string {
  for (const part of [ownerId, bookmarkId, name]) {
    if (!part || part.includes("/") || part === "." || part === "..") {
      throw new Error(`Not a usable storage key part: "${part}"`);
    }
  }
  return `${ownerId}/${area}/${bookmarkId}/${name}`;
}

export type StoredFile = { body: Uint8Array; contentType: string; contentEncoding: string | null };

export type FileStore = {
  put(
    key: string,
    body: Uint8Array,
    contentType: string,
    options?: { contentEncoding?: string },
  ): Promise<void>;
  /** The file, or null when there is none. */
  get(key: string): Promise<StoredFile | null>;
  remove(key: string): Promise<void>;
  /** A read link that stops working after `seconds` (R2 stays private, pattern 12). */
  signedUrl(key: string, seconds: number): Promise<string>;
};

export type StorageConfig = {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
};

/**
 * The store for this environment, or null when R2 isn't set up. Each
 * environment has its own bucket: staging for previews, live for production.
 */
export function storageFromEnv(env: Record<string, string | undefined>): FileStore | null {
  const { R2_ACCOUNT_ID, R2_FILES_BUCKET, R2_FILES_ACCESS_KEY_ID, R2_FILES_SECRET_ACCESS_KEY } =
    env;
  if (!R2_ACCOUNT_ID || !R2_FILES_BUCKET || !R2_FILES_ACCESS_KEY_ID || !R2_FILES_SECRET_ACCESS_KEY)
    return null;
  return createStore({
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    bucket: R2_FILES_BUCKET,
    accessKeyId: R2_FILES_ACCESS_KEY_ID,
    secretAccessKey: R2_FILES_SECRET_ACCESS_KEY,
  });
}

export function createStore(config: StorageConfig, fetcher: typeof fetch = fetch): FileStore {
  const client = new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: config.region ?? "auto",
    retries: 0,
  });
  const address = (key: string) => `${config.endpoint}/${config.bucket}/${encodePath(key)}`;
  const send = async (
    method: string,
    key: string,
    body?: Uint8Array,
    headers: Record<string, string> = {},
  ) => {
    const signed = await client.sign(address(key), {
      method,
      headers,
      body: body as BodyInit | undefined,
    });
    // Send the bytes themselves, not the signed Request: its body is a stream,
    // which goes out in chunks with no Content-Length, and R2 refuses that (411).
    return fetcher(signed.url, {
      method,
      headers: signed.headers,
      body: body as BodyInit | undefined,
    });
  };
  return {
    async put(key, body, contentType, options = {}) {
      const headers: Record<string, string> = { "content-type": contentType };
      if (options.contentEncoding) headers["content-encoding"] = options.contentEncoding;
      const res = await send("PUT", key, body, headers);
      if (!res.ok) throw new Error(`Couldn't store the file (R2 answered ${res.status})`);
    },
    async get(key) {
      const res = await send("GET", key);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Couldn't read the file (R2 answered ${res.status})`);
      return {
        body: new Uint8Array(await res.arrayBuffer()),
        contentType: res.headers.get("content-type") ?? "application/octet-stream",
        contentEncoding: res.headers.get("content-encoding"),
      };
    },
    async remove(key) {
      const res = await send("DELETE", key);
      if (!res.ok && res.status !== 404)
        throw new Error(`Couldn't remove the file (R2 answered ${res.status})`);
    },
    async signedUrl(key, seconds) {
      const url = new URL(address(key));
      url.searchParams.set("X-Amz-Expires", String(Math.round(seconds)));
      const signed = await client.sign(url, { method: "GET", aws: { signQuery: true } });
      return signed.url;
    },
  };
}

/** RFC 3986 encoding of each part of a key. */
function encodePath(key: string): string {
  return key
    .split("/")
    .map((part) =>
      encodeURIComponent(part).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join("/");
}
