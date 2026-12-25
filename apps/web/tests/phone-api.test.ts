import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as categories, POST as createCategory } from "../app/api/phone/categories/route";
import { GET as guesses } from "../app/api/phone/category-guesses/[id]/route";
import { GET as extensionGuesses } from "../app/api/extension/category-guesses/[id]/route";
import { GET as links } from "../app/api/phone/links/route";
import { POST as save } from "../app/api/phone/save/route";
import { POST as reddit } from "../app/api/phone/reddit/route";
import { POST as sheet } from "../app/api/phone/sheet/route";
import { POST as session } from "../app/api/phone/session/route";
import { POST as undo } from "../app/api/phone/undo/route";
import { POST as webSignIn } from "../app/api/phone/web-sign-in/route";
import { connectLink, connectScheme } from "../lib/phone/session";
import { noteWithSheet } from "../lib/phone/sheet";
import { captureFitsBookmark, redditAddressToRead } from "../lib/reddit/keep-capture";

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://shoebox.test${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

describe("the Android app's connect link (spec 10)", () => {
  it("opens the app with the token and the site it came from", () => {
    const link = new URL(
      connectLink("https://bookmarking-app-one.vercel.app", "abc123", "shoebox"),
    );
    expect(link.protocol).toBe("shoebox:");
    expect(link.host).toBe("connect");
    expect(link.searchParams.get("token")).toBe("abc123");
    expect(link.searchParams.get("site")).toBe("https://bookmarking-app-one.vercel.app");
  });

  it("opens the live app from live Shoebox, and the test app from previews", () => {
    expect(connectScheme({ VERCEL_ENV: "production" })).toBe("shoebox");
    expect(connectScheme({ VERCEL_ENV: "preview" })).toBe("shoebox-test");
    expect(connectScheme({})).toBe("shoebox-test");
  });
});

describe("the Android app's calls (spec 2.1)", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("refuse saving, undoing and web sign-in without the app's sign-in, before reaching the database", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_test");
    const params = { params: Promise.resolve({ id: "x" }) };
    for (const call of [
      save(post("/api/phone/save", { clientSaveId: "a", text: "https://x.y" })),
      undo(post("/api/phone/undo", { clientSaveId: "a" })),
      webSignIn(post("/api/phone/web-sign-in", {})),
      sheet(post("/api/phone/sheet", { clientSaveId: "a", categoryIds: [] })),
      reddit(post("/api/phone/reddit", { id: "b1", problem: "no-post" })),
      categories(new Request("https://shoebox.test/api/phone/categories")),
      links(new Request("https://shoebox.test/api/phone/links")),
      guesses(new Request("https://shoebox.test/api/phone/category-guesses/x"), params),
      extensionGuesses(
        new Request("https://shoebox.test/api/extension/category-guesses/x"),
        params,
      ),
      createCategory(post("/api/phone/categories", { name: "Bread" })),
    ]) {
      const response = await call;
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({ error: "signed-out" });
    }
  });

  it("asks for a new connect link when the token is missing", async () => {
    const response = await session(post("/api/phone/session", {}));
    expect(response.status).toBe(400);
  });

  it("explains when connecting isn't set up", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const response = await session(post("/api/phone/session", { token: "abc" }));
    expect(response.status).toBe(401);
    expect((await response.json()).error).toMatch(/isn't set up/);
  });
});

describe("the save sheet's note (SAVE-5)", () => {
  it("puts the sheet's text first, above what came with the share", () => {
    expect(noteWithSheet("", "Try this recipe")).toBe("Try this recipe");
    expect(noteWithSheet("Shared text", "Try this recipe")).toBe("Try this recipe\n\nShared text");
  });

  it("adds nothing for an empty box, or when the same text is sent twice", () => {
    expect(noteWithSheet("Shared text", "  ")).toBeNull();
    expect(noteWithSheet("Try this\n\nShared text", "Try this")).toBeNull();
  });
});

describe("Reddit comments read on the phone (spec 3, capture route 2)", () => {
  it("opens a saved post by its id, and a share link as it is", () => {
    expect(redditAddressToRead("https://old.reddit.com/r/Sourdough/comments/abc123/my_loaf/")).toBe(
      "https://www.reddit.com/comments/abc123/",
    );
    expect(redditAddressToRead("https://www.reddit.com/r/Sourdough/s/AbCdEf")).toBe(
      "https://www.reddit.com/r/Sourdough/s/AbCdEf",
    );
    expect(redditAddressToRead("https://www.reddit.com/r/Sourdough/")).toBeNull();
    expect(redditAddressToRead("https://en.wikipedia.org/wiki/Bread")).toBeNull();
  });

  it("keeps a capture only for the post its bookmark links to", () => {
    expect(captureFitsBookmark("https://www.reddit.com/r/a/comments/abc123/x/", "ABC123")).toBe(
      true,
    );
    expect(captureFitsBookmark("https://www.reddit.com/r/a/comments/abc123/x/", "zzz999")).toBe(
      false,
    );
    expect(captureFitsBookmark("https://redd.it/abc123", "abc123")).toBe(true);
    expect(captureFitsBookmark("https://www.reddit.com/r/a/s/AbCdEf", "abc123")).toBe(true);
    expect(captureFitsBookmark("https://en.wikipedia.org/wiki/Bread", "abc123")).toBe("not-reddit");
  });
});
