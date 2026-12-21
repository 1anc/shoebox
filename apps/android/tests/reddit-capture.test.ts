import { readFileSync } from "node:fs";
import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { captureOnPhone, type PhoneCaptureResult } from "../src/reddit-capture";

const post = readFileSync(
  new URL("../../../tests/fixtures/reddit/post.html", import.meta.url),
  "utf8",
);
const options = { cap: 1000, timeLimitMs: 2000, roundMs: 5 };

describe("The phone's Reddit reader (spec 3, capture route 2)", () => {
  it("leaves the post and its comments for the app to pick up", async () => {
    const { document } = parseHTML(post);
    const host: { shoeboxRedditResult?: PhoneCaptureResult } = {};
    await captureOnPhone(document as unknown as Document, options, host);
    const result = host.shoeboxRedditResult;
    expect(result?.state).toBe("done");
    expect(result && "capture" in result && result.capture.post.redditId).toBe("abc123");
    expect(result && "capture" in result && result.capture.comments.length).toBeGreaterThan(0);
  });

  it("keeps at most the cap", async () => {
    const { document } = parseHTML(post);
    const host: { shoeboxRedditResult?: PhoneCaptureResult } = {};
    await captureOnPhone(document as unknown as Document, { ...options, cap: 2 }, host);
    const result = host.shoeboxRedditResult;
    expect(result && "capture" in result && result.capture.comments).toHaveLength(2);
  });

  it("says so when the page has no post", async () => {
    const { document } = parseHTML("<html><body><p>Page not found</p></body></html>");
    const host: { shoeboxRedditResult?: PhoneCaptureResult } = {};
    await captureOnPhone(document as unknown as Document, options, host);
    expect(host.shoeboxRedditResult).toEqual({ state: "done", problem: "no-post" });
  });
});
