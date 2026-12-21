import { describe, expect, it } from "vitest";
import { NeedsDetails } from "../src/lib/autofill";

describe("NeedsDetails", () => {
  const list = () => new NeedsDetails(["example.com/broken"]);

  it("wants only pages that are in the list", () => {
    expect(list().wanted("https://www.example.com/broken?utm_source=x")).toBe("example.com/broken");
    expect(list().wanted("https://example.com/fine")).toBeNull();
    expect(list().wanted("vivaldi://settings")).toBeNull();
    expect(list().wanted(undefined)).toBeNull();
  });

  it("matches the address a tab started from, before a redirect (#123)", () => {
    const needs = new NeedsDetails(["example.com/s/share"]);
    expect(needs.wanted("https://example.com/s/share", "https://example.com/post")).toBe(
      "example.com/s/share",
    );
    expect(needs.wanted(undefined, "https://example.com/post")).toBeNull();
  });

  it("tries each page once, and forgets a page once it is filled in", () => {
    const needs = list();
    needs.tryOnce("example.com/broken");
    expect(needs.wanted("https://example.com/broken")).toBeNull();
    const again = list();
    again.done("example.com/broken");
    expect(again.toArray()).toEqual([]);
  });
});
