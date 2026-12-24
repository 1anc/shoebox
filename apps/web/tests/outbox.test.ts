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
function makeServer(me = "") {
  const ledger = memoryLedger(me);
  const made: { name: string; args: unknown[] }[] = [];
  const server = {
    made,
    /** The ids of what was made. */
    ids: [] as string[],
    mode: "ok" as Mode,
    /** What the action answers. */
    answer: (_change: Kept): unknown => ({ ok: true }),
    /** Requests that were given up on, still able to arrive. */
    late: [] as (() => Promise<unknown>)[],
    posts: 0,
    /** How long a request takes to arrive. */
    slow: 0,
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
    const { slow } = server;
    if (slow) await new Promise((r) => setTimeout(r, slow));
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
            { id, age, source: "phone", madeAt: change.madeAt, owner: change.owner },
            { field: name.replace("Many", ""), subjects: [String(args[0])] },
            async () => {
              const answer = server.answer(change);
              made.push({ name, args });
              server.ids.push(id);
              return answer;
            },
          ),
        ),
      );
    },
    settle: (id, owner) =>
      line(async () => {
        const { state, result } = (await ledger.settle(id, owner))!;
        return state === "done" ? { state, result } : ({ state } as Reply);
      }),
  };
  return { server, wire };
}

/** The browser's storage, shared by the pages of one browser. */
function makeStorage() {
  const pages = new Map<object, { changes: Kept[]; open: boolean }>();
  return {
    all: () => [...pages.values()].flatMap((p) => p.changes),
    page() {
      const key = {};
      pages.set(key, { changes: [], open: true });
      const store: Store = {
        keep: (changes) => void pages.set(key, { changes: structuredClone(changes), open: true }),
        async adopt(owner, freshAfter, take) {
          const gone = [...pages].filter(
            ([, p]) => !p.open && p.changes.some((c) => c.owner === owner),
          );
          const old = gone.filter(([, p]) => p.changes.every((c) => c.madeAt <= freshAfter));
          const left = old.flatMap(([, p]) => p.changes.filter((c) => c.owner === owner));
          for (const [, p] of old) p.changes = p.changes.filter((c) => c.owner !== owner);
          if (left.length) store.keep(take(left));
          return old.length < gone.length;
        },
      };
      return { store, close: () => (pages.get(key)!.open = false) };
    },
  };
}

let ids = 0;
function openPage(wire: Wire, storage = makeStorage(), owner = "") {
  const page = storage.page();
  let open = true;
  // A closed page sends nothing any more, and hears nothing.
  const ifOpen = (reply: Promise<Reply>) =>
    reply.then((r) => (open ? r : new Promise<Reply>(() => {})));
  const line: Wire = {
    post: (...sent) => (open ? ifOpen(wire.post(...sent)) : new Promise(() => {})),
    settle: (...asked) => (open ? ifOpen(wire.settle(...asked)) : new Promise(() => {})),
  };
  const close = () => {
    open = false;
    page.close();
  };
  const outbox = new Outbox(line, page.store, () => {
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

  it("a hung change holds up nothing but later changes to the same thing", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    archive(page.outbox, "b1");
    await pass(1);
    server.mode = "ok";
    const other = archive(page.outbox, "b2");
    const undo = archive(page.outbox, "b1", false);
    await pass(SECOND);
    expect(other.answer).toEqual({ ok: true });
    expect(undo.answer).toBeUndefined();
    // What the second one changed is loaded, though the first is still under way.
    expect(page.saved).toHaveBeenCalledTimes(1);
    await pass(10.5 * SECOND);
    expect(undo.answer).toEqual({ ok: true });
    expect(server.made.map((m) => m.args)).toEqual([
      ["b2", true],
      ["b1", true],
      ["b1", false],
    ]);
  });

  it("a hung tag or category on one bookmark doesn't hold up the same one on another", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    void page.outbox.send("Tag", "addTag", "b1", "recipe");
    void page.outbox.send("Food", "setBookmarkCategories", "b1", ["food"], []);
    void page.outbox.send("New", "createCategory", "Tea", null, "tea");
    await pass(1);
    server.mode = "ok";
    void page.outbox.send("Tag", "addTag", "b2", "recipe");
    void page.outbox.send("Food", "setBookmarkCategories", "b2", ["food"], []);
    // This one needs the category that isn't made yet.
    void page.outbox.send("Tea", "setBookmarkCategories", "b3", ["tea"], []);
    await pass(SECOND);
    expect(server.made.map((m) => m.args[0])).toEqual(["b2", "b2"]);
  });

  it("changes that depend on each other go in order, whatever their kind", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    void page.outbox.send(
      "Add",
      "approveSuggestions",
      ["s1"],
      [{ bookmark_id: "b1", category_id: "food" }],
    );
    void page.outbox.send("Move", "moveCategory", "bread", null);
    await pass(1);
    server.mode = "ok";
    void page.outbox.send("Change", "setBookmarkCategories", "b1", [], ["food"]);
    void page.outbox.send("Trash", "trashCategory", "food");
    await pass(SECOND);
    expect(server.made).toEqual([]);
    await pass(15 * SECOND);
    const order = server.made.map((m) => m.name);
    expect(order).toHaveLength(4);
    expect(order.indexOf("approveSuggestions")).toBeLessThan(
      order.indexOf("setBookmarkCategories"),
    );
    expect(order.indexOf("moveCategory")).toBeLessThan(order.indexOf("trashCategory"));
  });

  it("a quick Undo is made, however long the first request took to arrive", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.slow = 3000;
    const first = archive(page.outbox, "b1");
    await pass(500);
    const undo = archive(page.outbox, "b1", false);
    server.slow = 10;
    await pass(5 * SECOND);
    expect(first.answer).toEqual({ ok: true });
    expect(undo.answer).toEqual({ ok: true });
    expect(server.made.map((m) => m.args[1])).toEqual([true, false]);
  });

  it("one that broke off on the server is asked about at once, as maybe saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.answer = () => {
      throw new Error("Cut off");
    };
    archive(page.outbox);
    await pass(SECOND);
    expect(page.now().asking).toMatchObject([{ label: "Archive b1", unsure: true }]);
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

  it("Save now first makes sure that no earlier copy was made after all", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    const done = follow(page.outbox.send("Your note", "addToBookmark", "b1", [], "Knead"));
    // Broke off, and then turns out to have been made.
    await pass(0);
    expect(done.answer).toEqual({ ok: true });
    const [made] = server.made;
    const id = `40000000-0000-0000-0000-${String(ids).padStart(12, "0")}`;
    page.outbox.putBack([
      {
        ...{ id, name: "addToBookmark", args: made!.args, label: "Your note", owner: "" },
        ...{ madeAt: Date.now(), state: "asking", unsure: true },
      },
    ]);
    page.outbox.saveNow([id]);
    await pass(SECOND);
    expect(server.made).toHaveLength(1);
    expect(page.now()).toMatchObject({ asking: [], sending: 0 });
  });

  it("what needs a category that wasn't made is asked about with it", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    void page.outbox.send("New category", "createCategory", "Tea", null, "tea");
    void page.outbox.send("Add to Tea", "setBookmarkCategories", "b1", ["tea"], []);
    await pass(3 * MINUTE);
    server.mode = "ok";
    await pass(15 * SECOND);
    expect(page.now().asking.map((c) => c.label)).toEqual(["New category", "Add to Tea"]);
    page.outbox.saveNow(page.now().asking.map((c) => c.id));
    await pass(SECOND);
    expect(server.made.map((m) => m.name)).toEqual(["createCategory", "setBookmarkCategories"]);
  });

  const undone = (page: ReturnType<typeof openPage>) => {
    const { answer, ids } = page.outbox.track(() => archive(page.outbox));
    return {
      first: answer,
      undo: () => page.outbox.track(() => archive(page.outbox, "b1", false), ids).answer,
    };
  };

  it("nobody is asked about a change that was undone meanwhile", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    const { undo } = undone(page);
    await pass(12 * SECOND);
    const back = undo();
    await pass(3 * MINUTE);
    server.mode = "ok";
    await pass(15 * SECOND);
    expect(back.answer).toEqual({ ok: true });
    expect(page.now()).toMatchObject({ asking: [], sending: 0 });
    expect(page.said).toEqual([]);
    for (const arrive of server.late) await arrive();
    expect(server.made).toEqual([]);
  });

  it("what is sent between a change and its Undo has nothing to do with that Undo", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    const { undo } = undone(page);
    await pass(SECOND);
    server.mode = "hangs";
    void page.outbox.send("Your note", "setNote", "b2", "Knead", "");
    undo();
    await pass(3 * MINUTE);
    server.mode = "ok";
    await pass(15 * SECOND);
    expect(page.now().asking.map((c) => c.label)).toEqual(["Your note", "Archive b1"]);
  });

  it("the Undo of something that is saved after all still finds it", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    const asked = { owner: "", madeAt: Date.now(), state: "asking", why: "Signed out" } as const;
    page.outbox.putBack([
      { ...asked, id: "old", name: "tagMany", args: [["b1"], "tea"], label: "Tag" },
      {
        ...{ ...asked, id: "undo", name: "undoTagMany", args: [["b1"], "tea", "old"] },
        ...{ label: "Undo: Tag", undoes: ["old"] },
      },
    ]);
    page.outbox.saveNow(["old", "undo"]);
    await pass(SECOND);
    expect(server.made.map((m) => m.name)).toEqual(["tagMany", "undoTagMany"]);
    expect(server.made[1]!.args[2]).toBe(server.ids[0]);
    expect(server.ids[0]).not.toBe("old");
  });

  it("an Undo whose app was closed is asked about when the change itself was made", async () => {
    const { server, wire } = makeServer();
    const storage = makeStorage();
    const page = openPage(wire, storage);
    server.mode = "answer lost";
    const { undo } = undone(page);
    await pass(SECOND);
    undo();
    await pass(SECOND);
    page.close();
    server.mode = "ok";
    const next = openPage(wire, storage);
    await pass(10 * SECOND);
    expect(next.now().asking).toMatchObject([{ args: ["b1", false] }]);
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

  it("isn't saved as someone else who signed in meanwhile, but kept", async () => {
    const { server, wire } = makeServer("someone else");
    const page = openPage(wire, makeStorage(), "me");
    const done = archive(page.outbox);
    await pass(SECOND);
    expect(server.made).toEqual([]);
    expect(done.answer).toMatchObject({ error: expect.stringContaining("Someone else") });
    await page.outbox.adopt("someone else");
    expect(page.now().asking).toEqual([]);
    await page.outbox.adopt("me");
    expect(page.now().asking).toHaveLength(1);
  });

  it("not knowing who is signed in changes nothing", async () => {
    const { server, wire } = makeServer("me");
    const page = openPage(wire, makeStorage(), "me");
    server.mode = "unreachable";
    archive(page.outbox);
    await page.outbox.adopt("");
    await pass(12 * SECOND);
    expect(page.now().late).toBe(1);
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

  const restore = (o: Outbox) => follow(o.send("Bring back X", "restoreBookmark", "x"));

  it("isn't done when bringing something back failed before it", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.mode = "hangs";
    restore(page.outbox);
    await pass(30 * SECOND);
    const empty = follow(page.outbox.send("Empty Trash", "emptyTrash"));
    await pass(2 * MINUTE);
    server.mode = "ok";
    await pass(15 * SECOND);
    expect(server.made).toEqual([]);
    expect(page.now().asking).toMatchObject([{ label: "Bring back X" }]);
    expect(empty.answer).toMatchObject({ error: expect.stringContaining("Nothing was deleted") });
    // Nor while the owner hasn't chosen yet.
    const again = follow(page.outbox.send("Delete X forever", "deleteBookmarkForever", "x"));
    await pass(SECOND);
    expect(again.answer).toMatchObject({ ok: false });
    expect(server.made).toEqual([]);
  });

  it("isn't done when the server refused to bring something back", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.answer = () => ({ ok: false, error: "No" });
    restore(page.outbox);
    const empty = follow(page.outbox.send("Empty Trash", "emptyTrash"));
    await pass(SECOND);
    expect(server.made.map((m) => m.name)).toEqual(["restoreBookmark"]);
    expect(empty.answer).toMatchObject({ ok: false });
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

  it("two notes on one bookmark that don't share their text are both kept", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.answer = () => ({ ok: false, error: "Couldn't save the note. Try again." });
    void page.outbox.send("Note", "setNote", "b1", "Call the plumber", "");
    void page.outbox.send("Note", "setNote", "b1", "Buy flour", "");
    await pass(0);
    expect(page.now().asking.map((c) => c.args[1])).toEqual(["Call the plumber", "Buy flour"]);
  });

  it("a refused note that was typed on isn't asked about once that is saved", async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.answer = () => ({ ok: false, error: "Couldn't save the note. Try again." });
    void page.outbox.send("Note", "setNote", "b1", "Knead", "");
    await pass(0);
    server.answer = () => ({ ok: true });
    void page.outbox.send("Note", "setNote", "b2", "Something else", "");
    await pass(0);
    expect(page.now().asking).toHaveLength(1);
    void page.outbox.send("Note", "setNote", "b1", "Knead longer", "");
    await pass(0);
    expect(page.now().asking).toEqual([]);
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

  it('a refused "+ New" save says why in its box, and is kept when that closes', async () => {
    const { server, wire } = makeServer();
    const page = openPage(wire);
    server.answer = () => ({ ok: false, error: "Couldn't save. Try again." });
    page.outbox.setBox(saveId);
    const done = save(page.outbox);
    await pass(0);
    expect(done.answer).toEqual({ ok: false, error: "Couldn't save. Try again." });
    expect(page.now()).toMatchObject({ box: null, asking: [] });
    page.outbox.setBox(null);
    expect(page.now().asking).toMatchObject([{ args: ["Bake on Sunday", saveId] }]);
  });

  it('a refused "+ New" save is kept when its box was closed already', async () => {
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
