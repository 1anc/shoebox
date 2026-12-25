import { describe, expect, it, vi } from "vitest";
import type { Api, SaveAnswer } from "../src/lib/api";
import type { SaveState } from "../src/lib/messages";
import { PopupSave, type QueuedSave } from "../src/lib/saver";
import { SavedLinks } from "../src/lib/saved-links";

// Bug #132: the popup waited for Shoebox before the owner could type
// or press Done (spec 2.2, EXT-1; product rule 1: saving never waits).

function memoryOutbox(start: QueuedSave[] = []) {
  let items = start;
  return { get: async () => items, set: async (next: QueuedSave[]) => void (items = next) };
}

/** An api whose save answers only when the test says so. */
function slowApi() {
  let answer: (value: SaveAnswer) => void = () => {};
  const api: Api = {
    save: vi.fn(() => new Promise<SaveAnswer>((resolve) => (answer = resolve))),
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
  };
  const reply = (already = false) =>
    answer({
      id: "bm-1",
      already,
      normalizedUrl: "example.com/a",
      savedAt: "2026-12-01T10:00:00Z",
      note: already ? "Old note" : "",
    });
  return { api, reply };
}

const options = (saved = new SavedLinks()) => ({
  isSaved: (url: string) => saved.has(url),
  signedIn: async () => true,
  onSaved: () => {},
  records: { get: async () => null, set: async () => {} },
});

describe("the popup never waits for Shoebox", () => {
  it("says Saved before Shoebox answers", async () => {
    const { api } = slowApi();
    const save = new PopupSave(api, memoryOutbox(), options());
    const state = await save.start("https://example.com/a", "A", () => {});
    expect(state.state).toBe("saved");
  });

  it("knows an already-saved page at once, and adds the date when Shoebox answers", async () => {
    const { api, reply } = slowApi();
    const updates: SaveState[] = [];
    const save = new PopupSave(api, memoryOutbox(), options(new SavedLinks(["example.com/a"])));
    expect((await save.start("https://example.com/a", "A", (s) => updates.push(s))).state).toBe(
      "already",
    );
    reply(true);
    await save.sent;
    expect(updates.at(-1)).toMatchObject({ state: "already", savedAt: "2026-12-01T10:00:00Z" });
  });

  it("Done before Shoebox answers still adds the note", async () => {
    const { api, reply } = slowApi();
    const outbox = memoryOutbox();
    const save = new PopupSave(api, outbox, options());
    await save.start("https://example.com/a", "A", () => {});
    save.setNote("Typed quickly");
    const done = save.finish();
    reply();
    await done;
    expect(api.addNote).toHaveBeenCalledWith("bm-1", "Typed quickly");
    expect(await outbox.get()).toEqual([]);
  });

  it("× before Shoebox answers takes the new save back", async () => {
    const { api, reply } = slowApi();
    const save = new PopupSave(api, memoryOutbox(), options());
    await save.start("https://example.com/a", "A", () => {});
    const cancelled = save.cancel();
    reply();
    await cancelled;
    expect(api.cancel).toHaveBeenCalledWith("bm-1", save.clientSaveId);
  });

  it("keeps the save in the extension until Shoebox has it", async () => {
    const { api } = slowApi();
    const outbox = memoryOutbox();
    const save = new PopupSave(api, outbox, options());
    await save.start("https://example.com/a", "A", () => {});
    expect(await outbox.get()).toEqual([
      { clientSaveId: save.clientSaveId, url: "https://example.com/a", title: "A", note: "" },
    ]);
  });
});
