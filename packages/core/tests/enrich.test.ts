import { describe, expect, it } from "vitest";
import {
  decodeText,
  detailsFromOembed,
  extractDetails,
  oembedAddress,
} from "../src/enrich/details";
import { isPrivateAddress } from "../src/enrich/fetch-page";
import { nextRetry } from "../src/jobs";

describe("page details (spec 2.3)", () => {
  it("prefers OpenGraph tags", () => {
    const html = `<html><head>
      <title>Fallback title</title>
      <meta property="og:title" content="Keeping a starter alive &amp; happy">
      <meta name="description" content="Plain description">
      <meta property="og:description" content='Feed it weekly'>
      <meta property="og:site_name" content="The Perfect Loaf">
      <meta property="og:type" content="article">
    </head><body>…</body></html>`;
    expect(extractDetails(html, "https://www.theperfectloaf.com/x", "text/html")).toEqual({
      title: "Keeping a starter alive & happy",
      description: "Feed it weekly",
      siteName: "The Perfect Loaf",
      type: "article",
    });
  });

  it("falls back to <title>, the meta description and the host", () => {
    const html = `<head><title>
      Quiet cafés in Belleville
    </title><meta content="Where to work" name="description"></head>`;
    expect(extractDetails(html, "https://allaboutberlin.com/cafes", "text/html")).toEqual({
      title: "Quiet cafés in Belleville",
      description: "Where to work",
      siteName: "allaboutberlin.com",
      type: "other",
    });
  });

  it("knows PDFs, videos and Reddit posts", () => {
    expect(extractDetails("", "https://arxiv.org/pdf/1", "application/pdf").type).toBe("pdf");
    const video = `<meta property="og:type" content="video.other">`;
    expect(extractDetails(video, "https://youtube.com/watch?v=1", "text/html").type).toBe("video");
    expect(extractDetails("", "https://www.reddit.com/r/x/comments/1/", "text/html").type).toBe(
      "reddit",
    );
  });

  // Bug #70: YouTube links never got a title from the page itself.
  it("asks YouTube and Vimeo through oEmbed, and no other site", () => {
    const watch = "https://www.youtube.com/watch?v=abc123";
    expect(oembedAddress(watch)).toBe(
      `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`,
    );
    expect(oembedAddress("https://youtu.be/abc123")).toMatch(
      /^https:\/\/www\.youtube\.com\/oembed/,
    );
    expect(oembedAddress("https://m.youtube.com/shorts/abc123")).toMatch(/youtube\.com\/oembed/);
    expect(oembedAddress("https://vimeo.com/123")).toMatch(/^https:\/\/vimeo\.com\/api\/oembed/);
    expect(oembedAddress("https://example.com/watch?v=1")).toBeNull();
  });

  it("reads an oEmbed answer, and refuses one without a title", () => {
    const json = JSON.stringify({
      title: "Shaping a boule &amp; batard",
      author_name: "Bake With Jack",
      provider_name: "YouTube",
      thumbnail_url: "https://i.ytimg.com/vi/abc123/hqdefault.jpg",
    });
    expect(detailsFromOembed(json, "https://youtu.be/abc123")).toEqual({
      title: "Shaping a boule & batard",
      description: "",
      siteName: "YouTube",
      type: "video",
    });
    expect(() => detailsFromOembed("{}", "https://youtu.be/abc123")).toThrow(/no title/);
  });

  it("decodes numbered characters", () => {
    expect(decodeText("It&#39;s &#x1F950; time")).toBe("It's 🥐 time");
  });
});

describe("the link fetcher refuses private networks (architecture pattern 11)", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "192.168.0.1",
    "172.16.5.5",
    "169.254.169.254",
    "::1",
    "fd00::1",
    "::ffff:127.0.0.1",
  ])("refuses %s", (ip) => expect(isPrivateAddress(ip)).toBe(true));
  it.each(["93.184.216.34", "172.32.0.1", "2606:4700::1111"])("allows %s", (ip) =>
    expect(isPrivateAddress(ip)).toBe(false),
  );
});

describe("job retries", () => {
  const now = new Date("2026-12-14T12:00:00Z");
  it("retries details after about 1 minute, 10 minutes and 1 hour, then daily for 7 days", () => {
    const at = (n: number) => nextRetry("fetch_details", n, now)?.toISOString();
    expect(at(1)).toBe("2026-12-14T12:01:00.000Z");
    expect(at(2)).toBe("2026-12-14T12:10:00.000Z");
    expect(at(3)).toBe("2026-12-14T13:00:00.000Z");
    expect(at(4)).toBe("2026-12-15T12:00:00.000Z");
    expect(at(10)).toBe("2026-12-15T12:00:00.000Z");
    expect(at(11)).toBeUndefined();
  });
});
