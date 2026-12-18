import { describe, expect, it } from "vitest";
import {
  atTop,
  pullDistance,
  pullReady,
  PULL_MAX,
  PULL_TRIGGER,
} from "../src/shoebox/pull-gesture";

describe("pull to refresh", () => {
  it("follows the finger at half speed, never up, and stops at the maximum", () => {
    expect(pullDistance(-30)).toBe(0);
    expect(pullDistance(40)).toBe(20);
    expect(pullDistance(1000)).toBe(PULL_MAX);
  });

  it("refreshes only once pulled past the mark", () => {
    expect(pullReady(pullDistance(PULL_TRIGGER * 2 - 2))).toBe(false);
    expect(pullReady(pullDistance(PULL_TRIGGER * 2))).toBe(true);
  });

  it("starts only when the page and the box under the finger are at the top", () => {
    const box = { scrollTop: 0, parentElement: null } as unknown as Element;
    const inner = { scrollTop: 0, parentElement: box } as unknown as Element;
    expect(atTop(inner, 0)).toBe(true);
    expect(atTop(inner, 5)).toBe(false);
    (box as { scrollTop: number }).scrollTop = 10;
    expect(atTop(inner, 0)).toBe(false);
    expect(atTop(null, 0)).toBe(true);
  });
});
