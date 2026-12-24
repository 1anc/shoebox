import { describe, expect, it, vi } from "vitest";
import type { Api } from "../src/lib/api";
import { PopupSave, sendQueued, type QueuedSave, type SaveRecord } from "../src/lib/saver";

// Bug #132 (second part): Vivaldi stopped the extension's background while
// the popup was open, and Done and × then failed with "Attempting to use a
// disconnected port object". A save must finish even after a restart.

function memoryOutbox(start: QueuedSave[] = []) {
  let items = start;
  return { get: async () => items, set: async (next: QueuedSave[]) => void (items = next) };
}

function memoryRecords() {
  const map = new Map<string, SaveRecord>();
  return {
    get: async (id: string) => map.get(id) ?? null,
    set: async (record: SaveRecord) => void map.set(record.clientSaveId, record),
  };
}

function fakeApi(): Api {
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
  };
}

describe("a popup save survives the background restarting", () => {
  const options = (records: ReturnType<typeof memoryRecords>) => ({
    isSaved: () => false,
    signedIn: async () => true,
    onSaved: () => {},
    records,
  });

  it("Done after a restart still adds the note", async () => {
    const api = fakeApi();
    const outbox = memoryOutbox();
    const records = memoryRecords();
    const before = new PopupSave(api, outbox, options(records));
    await before.start("https://example.com/a", "A", () => {});
    await before.sent;

    // The background restarts: only what was stored survives.
    const after = await PopupSave.restore(api, outbox, options(records), before.clientSaveId);
    expect(after).not.toBeNull();
    after!.setNote("After the restart");
    await after!.finish();
    expect(api.addNote).toHaveBeenCalledWith("bm-1", "After the restart");
  });

  it("× after a restart takes the new save back", async () => {
    const api = fakeApi();
    const outbox = memoryOutbox();
    const records = memoryRecords();
    const before = new PopupSave(api, outbox, options(records));
    await before.start("https://example.com/a", "A", () => {});
    await before.sent;
    const after = await PopupSave.restore(api, outbox, options(records), before.clientSaveId);
    await after!.cancel();
    expect(api.cancel).toHaveBeenCalledWith("bm-1", before.clientSaveId);
  });

  it("a save sent by the retry after a restart can still take its note and ×", async () => {
    const api = fakeApi();
    const records = memoryRecords();
    const outbox = memoryOutbox([
      { clientSaveId: "save-1", url: "https://example.com/a", title: "A", note: "" },
    ]);
    await records.set({
      clientSaveId: "save-1",
      url: "https://example.com/a",
      title: "A",
      note: "",
      answer: null,
      finished: false,
    });
    await sendQueued(api, outbox, () => {}, records);
    const after = await PopupSave.restore(api, outbox, options(records), "save-1");
    await after!.cancel();
    expect(api.cancel).toHaveBeenCalledWith("bm-1", "save-1");
  });
});
