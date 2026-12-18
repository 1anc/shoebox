import { describe, expect, it } from "vitest";
import { COPY_POLICY, withCopyHead } from "../../capture";

describe("the head of a saved copy (spec 8.3, architecture pattern 11)", () => {
  const at = new Date("2026-12-15T06:00:00Z");

  it("puts the no-scripts policy first in <head>", () => {
    const html = withCopyHead(
      '<html><head lang="en"><title>x</title></head></html>',
      "https://a.example/",
      at,
    );
    expect(html.indexOf("Content-Security-Policy")).toBeLessThan(html.indexOf("<title>"));
    expect(html).toContain(`content="${COPY_POLICY}"`);
    expect(html).toContain('<meta name="shoebox-source" content="https://a.example/">');
    expect(html).toContain('<meta name="shoebox-captured" content="2026-12-15T06:00:00.000Z">');
  });

  it("adds a <head> when the page has none", () => {
    expect(withCopyHead("<html><body>x</body></html>", "https://a.example/", at)).toMatch(
      /^<html><head><meta charset="utf-8">/,
    );
  });

  it("escapes the source address", () => {
    expect(
      withCopyHead("<html><head></head></html>", 'https://a.example/?q="><script>', at),
    ).toContain('content="https://a.example/?q=&quot;>&lt;script>"');
  });

  it("allows no scripts, frames or outside requests", () => {
    expect(COPY_POLICY).toContain("default-src 'none'");
    expect(COPY_POLICY).not.toMatch(/script-src|https?:/);
  });
});
