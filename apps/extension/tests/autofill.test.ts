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

  it("tries each page once, and forgets a page once it is filled in", () => {
    const needs = list();
    needs.tryOnce("example.com/broken");
    expect(needs.wanted("https://example.com/broken")).toBeNull();
    const again = list();
    again.done("example.com/broken");
    expect(again.toArray()).toEqual([]);
  });
});
