import { describe, expect, it, vi } from "vitest";
import { createApi, OfflineError, SignedOutError, type Api } from "../src/lib/api";
import { badgeColour, oklchToHex } from "../src/lib/badge-colour";
import {
  captureTitle,
  describeCapture,
  isCapturing,
  ringFraction,
} from "../src/lib/capture-progress";
import type { SaveState } from "../src/lib/messages";
import { Pace } from "@shoebox/core/enrich/reddit-open";
import { PopupSave, sendQueued, type QueuedSave } from "../src/lib/saver";
import { isWebPage, SavedLinks } from "../src/lib/saved-links";
import { cleanAddress, sessionFromConnect, type Session } from "../src/lib/session";

const session: Session = {
  address: "https://shoebox.example",
  accessToken: "a1",
  refreshToken: "r1",
  expiresAt: 2_000_000_000,
  email: "owner@example.com",
};

function memoryStore(start: Session | null = session) {
  let value = start;
  return { get: async () => value, set: async (s: Session | null) => void (value = s) };
}

function memoryOutbox(start: QueuedSave[] = []) {
  let items = start;
  return { get: async () => items, set: async (next: QueuedSave[]) => void (items = next) };
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("the Shoebox address", () => {
  it("keeps only the site part of what was typed", () => {
    expect(cleanAddress("bookmarking-app-one.vercel.app/library")).toBe(
      "https://bookmarking-app-one.vercel.app",
    );
    expect(cleanAddress(" https://x.vercel.app/ ")).toBe("https://x.vercel.app");
    expect(cleanAddress("http://localhost:3000")).toBe("http://localhost:3000");
  });

  it("refuses plain http on the internet, and things that aren't addresses", () => {
    expect(cleanAddress("http://shoebox.example")).toBeNull();
    expect(cleanAddress("shoebox")).toBeNull();
    expect(cleanAddress("")).toBeNull();
  });

  it("accepts only a complete sign-in from the connect page", () => {
    expect(sessionFromConnect({ ...session, address: undefined }, "https://s.example")).toEqual({
      ...session,
      address: "https://s.example",
    });
    expect(sessionFromConnect({ accessToken: "a" }, "https://s.example")).toBeNull();
    expect(sessionFromConnect("token", "https://s.example")).toBeNull();
  });
});

describe("the already-saved list (EXT-2)", () => {
  it("matches pages the way Shoebox spots duplicates", () => {
    const saved = new SavedLinks(["nature.com/articles/x"]);
    expect(saved.has("https://www.nature.com/articles/x/?utm_source=feed#top")).toBe(true);
    expect(saved.has("https://nature.com/articles/y")).toBe(false);
    saved.add("nature.com/articles/y");
    expect(saved.has("https://nature.com/articles/y")).toBe(true);
  });

  it("never marks browser pages", () => {
    expect(isWebPage("vivaldi://settings")).toBe(false);
    expect(isWebPage("chrome-extension://abc/popup.html")).toBe(false);
    expect(isWebPage(undefined)).toBe(false);
    expect(isWebPage("https://example.com/")).toBe(true);
  });
});

describe("talking to Shoebox", () => {
  it("sends the extension's sign-in with each call", async () => {
    const fetchFn = vi.fn(async () => json(200, { links: ["a.example/x"] }));
    const api = createApi(memoryStore(), fetchFn as unknown as typeof fetch);
    expect(await api.links()).toEqual({ links: ["a.example/x"] });
    expect(fetchFn).toHaveBeenCalledWith(
      "https://shoebox.example/api/extension/links",
      expect.objectContaining({
        headers: expect.objectContaining({ authorization: "Bearer a1" }),
        credentials: "include",
      }),
    );
  });

  it("sends a Reddit picture as raw bytes, with its address and size in the query", async () => {
    const fetchFn = vi.fn(async () => json(200, { ok: true, position: 1, already: false }));
    const api = createApi(memoryStore(), fetchFn as unknown as typeof fetch);
    const picture = new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" });
    await api.redditImage("bm-1", "https://i.redd.it/a.png", picture, { w: 4, h: 3 });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      "https://shoebox.example/api/extension/reddit-image?id=bm-1&url=https%3A%2F%2Fi.redd.it%2Fa.png&w=4&h=3",
    );
    expect(init.body).toBe(picture);
    expect(init.headers).toMatchObject({ "content-type": "image/png", authorization: "Bearer a1" });
  });

  it("refreshes a sign-in that's about to run out, once, before calling", async () => {
    const store = memoryStore({ ...session, expiresAt: 1000 });
    const fetchFn = vi.fn(async (url: string) =>
      url.endsWith("/session")
        ? json(200, { accessToken: "a2", refreshToken: "r2", expiresAt: 2_000_000_000 })
        : json(200, { links: [] }),
    );
    const api = createApi(store, fetchFn as unknown as typeof fetch, () => 1_000_000);
    await Promise.all([api.links(), api.links()]);
    expect(fetchFn.mock.calls.filter(([url]) => String(url).endsWith("/session"))).toHaveLength(1);
    expect((await store.get())?.refreshToken).toBe("r2");
  });

  it("forgets a sign-in Shoebox no longer accepts", async () => {
    const store = memoryStore();
    const api = createApi(store, (async () =>
      json(401, { error: "signed-out" })) as unknown as typeof fetch);
    await expect(api.links()).rejects.toBeInstanceOf(SignedOutError);
    expect(await store.get()).toBeNull();
  });

  it("says when Shoebox can't be reached", async () => {
    const api = createApi(memoryStore(), (async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch);
    await expect(api.links()).rejects.toBeInstanceOf(OfflineError);
  });

  it("is signed out without a sign-in", async () => {
    const api = createApi(memoryStore(null), vi.fn() as unknown as typeof fetch);
    await expect(api.links()).rejects.toBeInstanceOf(SignedOutError);
  });
});

function fakeApi(overrides: Partial<Api> = {}): Api {
  return {
    save: vi.fn(async () => ({
      id: "bm-1",
      already: false,
      normalizedUrl: "example.com/a",
      savedAt: null,
      note: "",
    })),
    addNote: vi.fn(async () => ({ noteAdded: true })),
    cancel: vi.fn(async () => ({ ok: true as const })),
    links: vi.fn(async () => ({ links: [] })),
    reddit: vi.fn(async () => ({ ok: true as const, commentsSaved: 0, linksAdded: 0 })),
    redditProblem: vi.fn(async () => ({ ok: true as const })),
    categories: vi.fn(async () => ({ categories: [], suggested: [] })),
    guesses: vi.fn(async () => ({ categories: [], settled: true })),
    createCategory: vi.fn(async () => ({ id: "cat-new" })),
    addCategories: vi.fn(async () => ({ ok: true as const })),
    redditImage: vi.fn(async () => ({ ok: true as const, position: 1, already: false })),
    details: vi.fn(async () => ({ ok: true as const, id: "bm-1" })),
    ...overrides,
  };
}

const opts = {
  isSaved: () => false,
  signedIn: async () => true,
  onSaved: () => {},
  records: { get: async () => null, set: async () => {} },
};

/** Starts a save and waits for Shoebox's answer; returns the popup's last state. */
async function saveAndWait(save: PopupSave, url: string, title: string) {
  let last: SaveState | null = null;
  await save.start(url, title, (state) => (last = state));
  await save.sent;
  return last!;
}

describe("a save from the popup (spec 2.1 and 2.2)", () => {
  it("adds the note when the popup closes (SAVE-3, SAVE-5)", async () => {
    const api = fakeApi();
    const save = new PopupSave(api, memoryOutbox(), opts);
    expect((await saveAndWait(save, "https://example.com/a", "A")).state).toBe("saved");
    save.setNote("  Worth reading  ");
    await save.finish();
    await save.finish();
    expect(api.addNote).toHaveBeenCalledTimes(1);
    expect(api.addNote).toHaveBeenCalledWith("bm-1", "Worth reading");
  });

  it("adds the ticked categories when the popup closes (spec 2.2)", async () => {
    const api = fakeApi();
    const save = new PopupSave(api, memoryOutbox(), opts);
    await saveAndWait(save, "https://example.com/a", "A");
    save.setCategories(["cat-1", "cat-2"]);
    await save.finish();
    expect(api.addCategories).toHaveBeenCalledWith("bm-1", ["cat-1", "cat-2"]);
    expect(api.addNote).not.toHaveBeenCalled();
  });

  it("sends the ticked categories with a save that waited for a connection", async () => {
    const outbox = memoryOutbox();
    const api = fakeApi({
      save: vi.fn(async () => {
        throw new OfflineError("offline");
      }),
    });
    const save = new PopupSave(api, outbox, opts);
    await saveAndWait(save, "https://example.com/a", "A");
    save.setCategories(["cat-1"]);
    await save.finish();
    expect(api.addCategories).not.toHaveBeenCalled();
    expect((await outbox.get())[0]).toMatchObject({ categoryIds: ["cat-1"] });
  });

  it("asks which categories fit once Shoebox has the save, and never holds it up", async () => {
    const guesses = vi.fn(async () => ({ categories: ["cat-1"], settled: false }));
    const api = fakeApi({ guesses });
    const save = new PopupSave(api, memoryOutbox(), opts);
    await saveAndWait(save, "https://example.com/a", "A");
    expect(guesses).not.toHaveBeenCalled();
    expect(await save.guesses()).toEqual({ categories: ["cat-1"], settled: false });
    expect(guesses).toHaveBeenCalledWith("bm-1");
    guesses.mockRejectedValue(new OfflineError("offline"));
    expect(await save.guesses()).toBe("failed");
    // Done works the same with an answer that never comes.
    guesses.mockReturnValue(new Promise(() => {}));
    void save.guesses();
    save.setNote("Still here");
    await save.finish();
    expect(api.addNote).toHaveBeenCalledWith("bm-1", "Still here");
  });

  it("has no answer to ask with while the save waits for a connection", async () => {
    const api = fakeApi({
      save: vi.fn(async () => {
        throw new OfflineError("offline");
      }),
    });
    const save = new PopupSave(api, memoryOutbox(), opts);
    await saveAndWait(save, "https://example.com/a", "A");
    expect(await save.guesses()).toBe("unsent");
    expect(api.guesses).not.toHaveBeenCalled();
  });

  it("takes back a new save on Cancel, and nothing more (SAVE-6)", async () => {
    const api = fakeApi();
    const save = new PopupSave(api, memoryOutbox(), opts);
    await saveAndWait(save, "https://example.com/a", "A");
    save.setNote("ignored");
    await save.cancel();
    await save.finish();
    expect(api.cancel).toHaveBeenCalledWith("bm-1", save.clientSaveId);
    expect(api.addNote).not.toHaveBeenCalled();
  });

  // Bug: after ×, the toolbar still showed the ✓ mark for the page.
  it("tells the toolbar mark when a save is taken back", async () => {
    const onCancelled = vi.fn();
    const save = new PopupSave(fakeApi(), memoryOutbox(), { ...opts, onCancelled });
    await saveAndWait(save, "https://example.com/a", "A");
    await save.cancel();
    expect(onCancelled).toHaveBeenCalledWith("example.com/a");
  });

  it("never takes back a page that was saved before", async () => {
    const api = fakeApi({
      save: vi.fn(async () => ({
        id: "bm-9",
        already: true,
        normalizedUrl: "example.com/a",
        savedAt: "2026-12-01T10:00:00Z",
        note: "Old note",
      })),
    });
    const save = new PopupSave(api, memoryOutbox(), opts);
    expect(await saveAndWait(save, "https://example.com/a", "A")).toMatchObject({
      state: "already",
      savedAt: "2026-12-01T10:00:00Z",
      note: "Old note",
    });
    await save.cancel();
    expect(api.cancel).not.toHaveBeenCalled();
  });

  it("keeps a save made offline, with its note, and sends it later", async () => {
    const outbox = memoryOutbox();
    const offline = fakeApi({
      save: vi.fn(async () => {
        throw new OfflineError("offline");
      }),
    });
    const save = new PopupSave(offline, outbox, opts);
    expect((await saveAndWait(save, "https://example.com/a", "A")).state).toBe("queued");
    save.setNote("For later");
    await save.finish();
    expect(await outbox.get()).toEqual([
      {
        clientSaveId: save.clientSaveId,
        url: "https://example.com/a",
        title: "A",
        note: "For later",
      },
    ]);

    const online = fakeApi();
    const marked: string[] = [];
    expect(await sendQueued(online, outbox, (url) => marked.push(url))).toBe(0);
    expect(online.save).toHaveBeenCalledWith(expect.objectContaining({ note: "For later" }));
    expect(marked).toEqual(["example.com/a"]);
    expect(await outbox.get()).toEqual([]);
  });

  it("asks to connect first when signed out", async () => {
    const api = fakeApi();
    const save = new PopupSave(api, memoryOutbox(), { ...opts, signedIn: async () => false });
    expect(await save.start("https://example.com/a", "A", () => {})).toEqual({
      state: "signed-out",
    });
    expect(api.save).not.toHaveBeenCalled();
  });

  it("refuses browser pages", async () => {
    const api = fakeApi();
    const save = new PopupSave(api, memoryOutbox(), opts);
    expect(await save.start("vivaldi://settings", "Settings", () => {})).toEqual({
      state: "cannot",
    });
    expect(api.save).not.toHaveBeenCalled();
  });
});

describe("the toolbar mark's colour", () => {
  it("comes from the brand dials in tokens.css", () => {
    expect(badgeColour()).toMatch(/^#[0-9a-f]{6}$/);
    expect(oklchToHex(1, 0, 0)).toBe("#ffffff");
    expect(oklchToHex(0, 0, 0)).toBe("#000000");
  });
});

describe("Reddit capture progress (spec 3)", () => {
  it("fills the ring against Reddit's total, or the cap when smaller, never full until done", () => {
    expect(ringFraction(100, 400, 1000)).toBe(0.25);
    expect(ringFraction(500, 5000, 1000)).toBe(0.5);
    expect(ringFraction(50, null, 1000)).toBe(0.05);
    expect(ringFraction(400, 400, 1000)).toBe(0.95);
    expect(ringFraction(0, 400, 1000)).toBe(0.05);
  });

  it("follows the clock when time will run out before the comments do", () => {
    // Seen Dec 19: 274 of 3,708 after the full minute; the ring sat near a third, then jumped.
    expect(ringFraction(274, 3708, 1000, 0.9)).toBe(0.9);
    expect(ringFraction(800, 1000, 1000, 0.2)).toBe(0.8);
    expect(ringFraction(10, 1000, 1000, 1)).toBe(0.95);
  });

  it("gives hover text for the toolbar button", () => {
    expect(captureTitle({ state: "saving", loaded: 274, total: 3708, cap: 1000, at: 0 })).toBe(
      "Shoebox: saving comments, 274 of 3,708",
    );
    expect(captureTitle({ state: "saving", loaded: 12, total: null, cap: 1000, at: 0 })).toBe(
      "Shoebox: saving comments, 12 so far",
    );
    expect(captureTitle({ state: "done", kept: 423, total: 1299 })).toBe(
      "Shoebox: saved, with 423 of 1,299 comments",
    );
    expect(captureTitle({ state: "done", kept: 7, total: 6 })).toBe(
      "Shoebox: saved, with 7 comments",
    );
    expect(captureTitle({ state: "failed", reason: "not-sent" })).toBe(
      "Shoebox: saved, but the comments couldn't be saved",
    );
  });

  it("says in plain words how far it got", () => {
    expect(describeCapture({ state: "saving", loaded: 120, total: 1299, cap: 1000, at: 0 })).toBe(
      "Saving comments: 120 of 1,299. Keep this tab open.",
    );
    expect(describeCapture({ state: "saving", loaded: 12, total: null, cap: 1000, at: 0 })).toBe(
      "Saving comments: 12 so far. Keep this tab open.",
    );
    expect(describeCapture({ state: "done", kept: 423, total: 1299 })).toBe(
      "Saved 423 of 1,299 comments.",
    );
    expect(describeCapture({ state: "done", kept: 7, total: 6 })).toBe("Saved 7 comments.");
    expect(describeCapture({ state: "failed", reason: "unreadable" })).toBe(
      "Couldn't read the comments on this page.",
    );
  });

  it("counts a capture silent for half a minute as stopped, so the ✓ comes back", () => {
    const saving = { state: "saving" as const, loaded: 1, total: 2, cap: 1000, at: 1_000 };
    expect(isCapturing(saving, 20_000)).toBe(true);
    expect(isCapturing(saving, 40_000)).toBe(false);
    expect(isCapturing({ state: "done", kept: 1, total: 2 }, 2_000)).toBe(false);
    expect(isCapturing(null)).toBe(false);
  });
});

describe("Pace (how many Reddit loaders to open a round)", () => {
  it("starts at 2 and adds one a round while Reddit answers, up to 4", () => {
    const pace = new Pace();
    expect(pace.perRound).toBe(2);
    for (let i = 0; i < 10; i++) pace.next(pace.perRound, 0);
    expect(pace.perRound).toBe(4);
    expect(pace.pauseMs).toBe(0);
  });

  it("halves and pauses as soon as one fails, pausing longer each time", () => {
    const pace = new Pace();
    for (let i = 0; i < 4; i++) pace.next(pace.perRound, 0);
    expect(pace.perRound).toBe(4);
    pace.next(3, 1);
    expect(pace).toMatchObject({ perRound: 2, pauseMs: 2500 });
    pace.next(1, 1);
    expect(pace).toMatchObject({ perRound: 1, pauseMs: 5000 });
    pace.next(0, 1);
    pace.next(0, 1);
    expect(pace).toMatchObject({ perRound: 1, pauseMs: 10_000 });
    pace.next(1, 0);
    expect(pace).toMatchObject({ perRound: 2, pauseMs: 0 });
  });

  it("stays as it is in a round where nothing was opened", () => {
    const pace = new Pace();
    pace.next(0, 0);
    expect(pace).toMatchObject({ perRound: 2, pauseMs: 0 });
  });
});
