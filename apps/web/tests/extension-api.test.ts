import { afterEach, describe, expect, it, vi } from "vitest";
import { isConnectedReply } from "../app/extension/connect/messages";
import { extensionAuth } from "../lib/extension/auth";

describe("the extension's calls (spec 2.2 and 10)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("explain when saving isn't set up", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const auth = await extensionAuth(new Request("https://shoebox.test/api/extension/links"));
    expect(auth.ok).toBe(false);
    if (!auth.ok) expect(auth.response.status).toBe(503);
  });

  it("refuse a call without the extension's sign-in, before reaching the database", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    for (const authorization of [undefined, "", "Basic abc", "Bearer"]) {
      const headers = authorization === undefined ? undefined : { authorization };
      const auth = await extensionAuth(
        new Request("https://shoebox.test/api/extension/links", { headers }),
      );
      expect(auth.ok).toBe(false);
      if (!auth.ok) {
        expect(auth.response.status).toBe(401);
        expect(await auth.response.json()).toEqual({ error: "signed-out" });
      }
    }
  });
});

describe("the connect page", () => {
  it("only accepts the extension's own reply", () => {
    expect(isConnectedReply({ type: "shoebox:connected" })).toBe(true);
    expect(isConnectedReply({ type: "something-else" })).toBe(false);
    expect(isConnectedReply("shoebox:connected")).toBe(false);
    expect(isConnectedReply(null)).toBe(false);
  });
});

describe("categories sent by the extension", () => {
  it("keep only plain ids, at most 50", async () => {
    const { categoryIdsFrom } = await import("../lib/extension/categories");
    expect(categoryIdsFrom(["a", 3, "", null, "b"])).toEqual(["a", "b"]);
    expect(categoryIdsFrom("a")).toEqual([]);
    expect(categoryIdsFrom(Array.from({ length: 80 }, (_, i) => `c${i}`))).toHaveLength(50);
  });
});
