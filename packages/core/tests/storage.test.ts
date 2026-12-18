import { AwsClient } from "aws4fetch";
import { describe, expect, it } from "vitest";
import { createStore, storageFromEnv, storageKey } from "../src/storage";

// Amazon's published Signature Version 4 examples for S3, to show the
// library signs the way R2 expects:
// https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html
// https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
const example = new AwsClient({
  accessKeyId: "AKIAIOSFODNN7EXAMPLE",
  secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
  service: "s3",
  region: "us-east-1",
});
const datetime = "20130524T000000Z";
const EMPTY = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

describe("request signing (architecture pattern 3)", () => {
  it("matches Amazon's GET Object example", async () => {
    const signed = await example.sign("https://examplebucket.s3.amazonaws.com/test.txt", {
      method: "GET",
      headers: { Range: "bytes=0-9", "x-amz-content-sha256": EMPTY },
      aws: { datetime, allHeaders: true },
    });
    expect(signed.headers.get("authorization")).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
        "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, " +
        "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
  });

  it("matches Amazon's signed-link example", async () => {
    const signed = await example.sign(
      "https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Expires=86400",
      { method: "GET", aws: { datetime, signQuery: true } },
    );
    expect(new URL(signed.url).searchParams.get("X-Amz-Signature")).toBe(
      "aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404",
    );
  });
});

describe("file storage", () => {
  it("files every key under its owner", () => {
    expect(storageKey("owner", "snapshots", "bookmark", "copy.html")).toBe(
      "owner/snapshots/bookmark/copy.html",
    );
    expect(() => storageKey("owner/../other", "snapshots", "b", "x")).toThrow();
    expect(() => storageKey("owner", "snapshots", "b", "")).toThrow();
  });

  it("is off until every R2 setting is there", () => {
    expect(storageFromEnv({ R2_ACCOUNT_ID: "a", R2_FILES_BUCKET: "b" })).toBeNull();
  });

  it("puts, reads and signs files in the environment's bucket", async () => {
    const calls: {
      url: string;
      method: string;
      headers: Record<string, string>;
      body: unknown;
    }[] = [];
    const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      calls.push({
        url: request.url,
        method: request.method,
        headers: Object.fromEntries(request.headers),
        body: init?.body,
      });
      if (request.method === "GET") return new Response(null, { status: 404 });
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;
    const store = createStore(
      {
        endpoint: "https://acc.r2.cloudflarestorage.com",
        bucket: "files-staging",
        accessKeyId: "k",
        secretAccessKey: "s",
      },
      fake,
    );
    await store.put("o/snapshots/b/c d.html", new Uint8Array([1]), "text/html", {
      contentEncoding: "gzip",
    });
    expect(calls[0]).toMatchObject({
      url: "https://acc.r2.cloudflarestorage.com/files-staging/o/snapshots/b/c%20d.html",
      method: "PUT",
    });
    expect(calls[0]!.headers).toMatchObject({
      "content-type": "text/html",
      "content-encoding": "gzip",
    });
    // The body goes to fetch as bytes, never as a stream: a stream is sent
    // in chunks without a length, and R2 refuses that (411 Length Required).
    expect(calls[0]!.body).toBeInstanceOf(Uint8Array);
    expect(calls[0]!.body).toEqual(new Uint8Array([1]));
    expect(calls[0]!.headers.authorization).toMatch(
      /\/auto\/s3\/aws4_request, SignedHeaders=content-encoding;host;/,
    );
    await expect(store.get("o/snapshots/b/missing.html")).resolves.toBeNull();
    await expect(store.signedUrl("o/snapshots/b/c.html", 300)).resolves.toMatch(
      /^https:\/\/acc\.r2\.cloudflarestorage\.com\/files-staging\/o\/snapshots\/b\/c\.html\?.*X-Amz-Expires=300.*X-Amz-Signature=[0-9a-f]{64}$/,
    );
  });
});
