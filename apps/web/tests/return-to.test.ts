import { describe, expect, it } from "vitest";
import { returnPath } from "../lib/return-to";

describe("returnPath (Issue #103)", () => {
  it("keeps a page of Shoebox, with its address", () => {
    expect(returnPath("/?favorite=1")).toBe("/?favorite=1");
    expect(returnPath("/c/abc?open=x&view=reader")).toBe("/c/abc?open=x&view=reader");
  });

  it("falls back to the Library for anything else", () => {
    expect(returnPath(undefined)).toBe("/");
    expect(returnPath("")).toBe("/");
    expect(returnPath("https://example.com/")).toBe("/");
    expect(returnPath("//example.com/")).toBe("/");
    expect(returnPath("/\\example.com")).toBe("/");
    expect(returnPath("/sign-in")).toBe("/");
    expect(returnPath("/auth/confirm?code=1")).toBe("/");
    expect(returnPath("/" + "a".repeat(3000))).toBe("/");
  });
});
