import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Outbox, type Kept, type Reply, type Store, type Wire } from "../app/library/outbox";
import { memoryLedger, once, type Sent } from "../lib/changes/once";

// What the owner sees and what the server has when an answer is late, lost or
// never comes (Issue #168). The server's own rules are the real ones (once.ts).

vi.mock("../app/library/change-list", () => ({}));

type Mode = "ok" | "hangs" | "unreachable" | "answer lost";
const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** A server that makes changes, and a line to it that can break. */
function makeServer() {
  const ledger = memoryLedger();
  const made: { name: string; args: unknown[] }[] = [];
  const server = {
    made,
    mode: "ok" as Mode,
    /** What the action answers. */
    answer: (_change: Kept): unknown => ({ ok: true }),
    /** Requests that were given up on, still able to arrive. */
    late: [] as (() => Promise<unknown>)[],
    posts: 0,
  };
  const reply = (sent: Sent<unknown>): Reply =>
    sent.state === "unreachable" ? null : (sent as Reply);
  const line = async (run: () => Promise<Reply>): Promise<Reply> => {
    const { mode } = server;
    if (mode === "unreachable") throw new TypeError("Failed to fetch");
    if (mode === "hangs") {
      server.late.push(run);
      return new Promise(() => {});
    }
    const answer = await run();
    return mode === "answer lost" ? new Promise(() => {}) : answer;
  };
  const wire: Wire = {
    post: (change, age) => {
      server.posts++;
      const { id, name } = change;
      const args = structuredClone(change.args);
      return line(async () =>
        reply(
          await once(
            ledger,
            { id, age },
            { field: name.replace("Many", ""), subjects: [String(args[0])] },
            async () => {
              made.push({ name, args });
              return server.answer(change);
            },
          ),
        ),
      );
    },
    settle: (id) =>
      line(async () => {
        const { state, result } = (await ledger.settle(id))!;
        return state === "done" ? { state, result } : ({ state } as Reply);
      }),
  };
  return { server, wire };
}

/** The browser's storage, shared by the pages of one browser. */
function makeStorage() {
  const pages = new Map<object, { owner: string; changes: Kept[]; open: boolean }>();
  return {
    all: () => [...pages.values()].flatMap((p) => p.changes),
    page() {
      const key = {};
      pages.set(key, { owner: "", changes: [], open: true });
      const store: Store = {
        keep: (owner, changes) =>
          void pages.set(key, { owner, changes: structuredClone(changes), open: true }),
        async adopt(owner, freshAfter, take) {
          const gone = [...pages].filter(([, p]) => !p.open && p.owner === owner);
          const old = gone.filter(([, p]) => p.changes.every((c) => c.madeAt <= freshAfter));
          for (const [k] of old) pages.delete(k);
          const left = old.flatMap(([, p]) => p.changes);
          if (left.length) store.keep(owner, take(left));
          return old.length < gone.length;
        },
      };
      return { store, close: () => (pages.get(key)!.open = false) };
    },
  };
}

let ids = 0;
function openPage(wire: Wire, storage = makeStorage(), owner = "me") {
  const { store, close } = storage.page();
  const outbox = new Outbox(wire, store, () => {
    ids += 1;
    return `40000000-0000-0000-0000-${String(ids).padStart(12, "0")}`;
  });
  const said: string[] = [];
  const saved = vi.fn();
  const caughtUp = vi.fn();
  outbox.onSay = (text) => said.push(text);
  outbox.onSaved = saved;
  outbox.onCaughtUp = caughtUp;
  void outbox.adopt(owner);
  return { outbox, said, saved, caughtUp, close, now: () => outbox.read() };
}
/** Follows a promise without waiting for it. */
function follow<T>(promise: Promise<T>) {
  const seen: { answer?: T } = {};
  void promise.then((a) => (seen.answer = a));
  return seen;
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
const archive = (o: Outbox, id = "b1", to = true) =>
  follow(o.send(`Archive ${id}`, "setArchived", id, to));

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("no answer from the server", () => {
  it("a change that is answered says nothing and keeps nothing", async () => {
    const { server, wire } = makeServer();
    const storage = makeStorage();
    const page = openPage(wire, storage);
    const done = archive(page.outbox);
    expect(storage.all()).toHaveLength(1);
    await pass(0);
    expect(done.answer).toEqual({ ok: true });
    expect(server.made).toHaveLength(1);
    expect(page.saved).toHaveBeenCalledTimes(1);
    expect(page.now()).toMatchObject({ late: 0, sending: 0, asking: [] });
    expect(storage.all()).toEqual([]);
    expect(page.caughtUp).not.toHaveBeenCalled();
  });

  it("a hung change says so after 11 seconds, then saves itself once the connection is back", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    const done = archive(page.outbox);
    await pass(10 * SECOND);
    expect(page.now().late).toBe(0);
    await pass(1.1 * SECOND);
    expect(page.now().late).toBe(1);
    expect(done.answer).toBeUndefined();
    server.mode = "ok";
    await pass(20 * SECOND);
    expect(done.answer).toEqual({ ok: true });
    expect(page.now().late).toBe(0);
    expect(page.caughtUp).toHaveBeenCalledTimes(1);
    // The hung copies arriving after all change nothing.
    for (const arrive of server.late) await arrive();
    expect(server.made).toHaveLength(1);
  });

  it("a change that was made, but whose answer was lost, isn't made twice", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "answer lost";
    const done = archive(page.outbox);
    await pass(15 * SECOND);
    server.mode = "ok";
    await pass(15 * SECOND);
    expect(done.answer).toEqual({ ok: true });
    expect(server.made).toHaveLength(1);
  });

  it("changes after a hung one follow in order, within seconds of it hanging", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    archive(page.outbox, "b1");
    await pass(1);
    server.mode = "ok";
    const second = archive(page.outbox, "b2");
    await pass(11.5 * SECOND);
    expect(second.answer).toEqual({ ok: true });
    expect(server.made.map((m) => m.args[0])).toEqual(["b1", "b2"]);
    // One load for both.
    expect(page.saved).toHaveBeenCalledTimes(1);
  });

  it("the connection coming back is tried at once", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "unreachable";
    const done = archive(page.outbox);
    await pass(20 * SECOND);
    server.mode = "ok";
    page.outbox.tryNow();
    await pass(0);
    expect(done.answer).toEqual({ ok: true });
  });

  it("a refusal is passed on, and isn't tried again", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.answer = () => ({ ok: false, error: "Couldn't save that change. Try again." });
    const done = archive(page.outbox);
    await pass(5 * MINUTE);
    expect(done.answer).toEqual({ ok: false, error: "Couldn't save that change. Try again." });
    expect(server.posts).toBe(1);
    expect(page.now().asking).toEqual([]);
  });
});

describe("after 2 minutes the owner is asked", () => {
  async function asked() {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    const done = archive(page.outbox);
    await pass(3 * MINUTE);
    expect(page.now().asking).toEqual([]);
    server.mode = "ok";
    await pass(15 * SECOND);
    return { server, page, done };
  }

  it("it isn't made by itself any more, not even when an old copy arrives", async () => {
    const { server, page, done } = await asked();
    // The screen goes back; the empty error means the notice already asks.
    expect(done.answer).toEqual({ ok: false, error: "" });
    expect(page.now().asking).toMatchObject([{ label: "Archive b1" }]);
    for (const arrive of server.late) await arrive();
    expect(server.made).toEqual([]);
    expect(page.caughtUp).not.toHaveBeenCalled();
  });

  it("Save now saves it once", async () => {
    const { server, page } = await asked();
    server.mode = "hangs";
    page.outbox.saveNow(page.now().asking.map((c) => c.id));
    expect(page.now()).toMatchObject({ asking: [], resuming: 1 });
    await pass(5 * SECOND);
    server.mode = "ok";
    await pass(20 * SECOND);
    expect(server.made).toHaveLength(1);
    expect(page.now().resuming).toBe(0);
    expect(page.caughtUp).toHaveBeenCalledTimes(1);
  });

  it("Save now never overwrites a newer change to the same thing", async () => {
    const { server, page } = await asked();
    archive(page.outbox, "b1", false);
    await pass(0);
    page.outbox.saveNow(page.now().asking.map((c) => c.id));
    await pass(SECOND);
    expect(server.made.map((m) => m.args)).toEqual([["b1", false]]);
    expect(page.said[0]).toContain("changed again since");
  });

  it("Don't save has Undo", async () => {
    const { page } = await asked();
    const gone = page.outbox.drop(page.now().asking.map((c) => c.id));
    expect(page.now().asking).toEqual([]);
    page.outbox.putBack(gone);
    expect(page.now().asking).toHaveLength(1);
  });
});

describe("the page closes, or the Android app is swiped away", () => {
  it("asks about a change that never arrived, and calls it off meanwhile", async () => {
    const { server, wire } = makeServer();
    const storage = makeStorage();
    const page = openPage(wire, storage);
    server.mode = "hangs";
    archive(page.outbox);
    await pass(3 * SECOND);
    page.close();
    // The closed page does nothing more.
    page.outbox.send = () => new Promise(() => {});
    server.mode = "ok";
    const next = openPage(wire, storage);
    await pass(6 * SECOND);
    expect(next.now().asking).toMatchObject([{ label: "Archive b1" }]);
    expect(storage.all().filter((c) => c.state === "asking")).toHaveLength(1);
  });

  it("says nothing about a change that did arrive", async () => {
    const { server, wire } = makeServer();
    const storage = makeStorage();
    const page = openPage(wire, storage);
    server.mode = "answer lost";
    archive(page.outbox);
    await pass(3 * SECOND);
    page.close();
    server.mode = "ok";
    const next = openPage(wire, storage);
    await pass(6 * SECOND);
    expect(next.now().asking).toEqual([]);
    expect(next.said).toEqual([]);
    expect(server.made).toHaveLength(1);
  });

  it("never shows them to someone else", async () => {
    const { server, wire } = makeServer();
    const storage = makeStorage();
    const page = openPage(wire, storage, "me");
    server.mode = "unreachable";
    archive(page.outbox);
    await pass(MINUTE);
    page.close();
    server.mode = "ok";
    const other = openPage(wire, storage, "someone else");
    await pass(MINUTE);
    expect(other.now().asking).toEqual([]);
  });

  it("leaves an open page's changes alone", async () => {
    const { server, wire } = makeServer();
    const storage = makeStorage();
    const first = openPage(wire, storage);
    server.mode = "unreachable";
    archive(first.outbox);
    await pass(30 * SECOND);
    const second = openPage(wire, storage);
    await pass(30 * SECOND);
    expect(second.now()).toMatchObject({ late: 0, sending: 0 });
  });
});

describe("deleting for good", () => {
  it("is never sent twice, nor by itself later", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    const done = follow(page.outbox.send("Empty Trash", "emptyTrash"));
    await pass(30 * SECOND);
    server.mode = "ok";
    await pass(15 * SECOND);
    expect(server.posts).toBe(1);
    expect(done.answer).toEqual({
      ok: false,
      error: "Not done: Empty Trash. Nothing was deleted.",
    });
    expect(page.now().asking).toEqual([]);
    for (const arrive of server.late) await arrive();
    expect(server.made).toEqual([]);
  });

  it("that did go through is told as done", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "answer lost";
    const done = follow(page.outbox.send("Empty Trash", "emptyTrash"));
    await pass(9 * SECOND);
    server.mode = "ok";
    await pass(15 * SECOND);
    expect(done.answer).toEqual({ ok: true });
    expect(server.made).toHaveLength(1);
  });
});

describe("typed text", () => {
  it("a refused note is kept, and only its latest text is asked about", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.answer = () => ({ ok: false, error: "Couldn't save the note. Try again." });
    void page.outbox.send("Note on “Rye”", "setNote", "b1", "Knead", "");
    void page.outbox.send("Note on “Rye”", "setNote", "b1", "Knead longer", "Knead");
    await pass(0);
    expect(page.now().asking).toMatchObject([
      { args: ["b1", "Knead longer", ""], why: "Couldn't save the note. Try again." },
    ]);
  });

  const saveId = "save-1";
  const save = (o: Outbox) => follow(o.send("New note", "saveNew", "Bake on Sunday", saveId));
  const rest = { note: "Overnight", categoryIds: ["food"] };

  it('an open "+ New" box says itself how its save is doing', async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    page.outbox.setBox(saveId);
    server.mode = "unreachable";
    save(page.outbox);
    await pass(12 * SECOND);
    expect(page.now()).toMatchObject({ box: "late", late: 0 });
    await pass(2 * MINUTE);
    server.mode = "ok";
    await pass(10 * SECOND);
    expect(page.now()).toMatchObject({ box: "asking", asking: [] });
    page.outbox.attach(saveId, "Bake on Monday", rest);
    // Closing the box leaves the text with the notice.
    page.outbox.setBox(null);
    expect(page.now().asking).toMatchObject([{ args: ["Bake on Monday", saveId], rest }]);
  });

  it('a "+ New" box closed before its save answered still adds its note and categories', async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.answer = () => ({ ok: true, id: "b9", already: false });
    server.mode = "unreachable";
    page.outbox.setBox(saveId);
    save(page.outbox);
    page.outbox.attach(saveId, "Bake on Sunday", rest);
    page.outbox.setBox(null);
    server.mode = "ok";
    await pass(5 * SECOND);
    expect(server.made.map((m) => m.name)).toEqual(["saveNew", "addToBookmark"]);
    expect(server.made[1]!.args).toEqual(["b9", ["food"], "Overnight"]);
  });

  it('a "+ New" box closed after its save answered sends what it still held', async () => {
    const { server, wire } = makeServer();
    const storage = makeStorage();
    const page = openPage(wire, storage);
    server.answer = () => ({ ok: true, id: "b9", already: false });
    page.outbox.setBox(saveId);
    save(page.outbox);
    await pass(0);
    page.outbox.attach(saveId, "Bake on Sunday", rest);
    // Kept, in case the app is swiped away right now.
    expect(storage.all()).toMatchObject([{ name: "addToBookmark", state: "asking" }]);
    page.outbox.setBox(null);
    await pass(0);
    expect(server.made.map((m) => m.name)).toEqual(["saveNew", "addToBookmark"]);
    expect(storage.all()).toEqual([]);
  });

  it('a refused "+ New" save is kept when its box is closed', async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.answer = () => ({ ok: false, error: "Couldn't save. Try again." });
    save(page.outbox);
    await pass(0);
    expect(page.now().asking).toMatchObject([
      { name: "saveNew", why: "Couldn't save. Try again." },
    ]);
  });
});
