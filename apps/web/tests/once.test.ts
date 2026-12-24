import { describe, expect, it, vi } from "vitest";
import { isChangeId, memoryLedger, once, readTag, type Ledger } from "../lib/changes/once";

const id = (n: number) => `30000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const about = { field: "archived", subjects: ["b1"] };
const ok = { ok: true };
/** A change that says nothing about where it came from, made `age` ms ago. */
const tagOf = (n: number, age = 0, more = {}) => ({
  ...{ id: id(n), age, source: "", madeAt: 0, owner: "" },
  ...more,
});

describe("a change is made at most once (Issue #168)", () => {
  it("made once when it is sent again, with the first answer", async () => {
    const ledger = memoryLedger();
    const make = vi.fn(async () => ok);
    const tag = tagOf(1);
    expect(await once(ledger, tag, about, make)).toEqual({ state: "answered", result: ok });
    expect(await once(ledger, tag, about, make)).toEqual({ state: "answered", result: ok });
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("not made a second time while the first copy is still running", async () => {
    const ledger = memoryLedger();
    let finish = () => {};
    const make = vi.fn(() => new Promise<object>((done) => (finish = () => done(ok))));
    const slow = once(ledger, tagOf(1), about, make);
    expect(await once(ledger, tagOf(1, 9000), about, make)).toEqual({ state: "running" });
    finish();
    await slow;
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("waits for another change to the same thing that is still being made", async () => {
    const ledger = memoryLedger();
    let finish = () => {};
    const slow = once(
      ledger,
      tagOf(1),
      about,
      () => new Promise<object>((done) => (finish = () => done(ok))),
    );
    const make = vi.fn(async () => ok);
    expect(await once(ledger, tagOf(2), about, make)).toEqual({ state: "running" });
    const other = { field: "archived", subjects: ["b2"] };
    expect((await once(ledger, tagOf(3), other, make)).state).toBe("answered");
    finish();
    await slow;
    expect((await once(ledger, tagOf(2), about, make)).state).toBe("answered");
  });

  it("not made when it arrives after the app called it off", async () => {
    const ledger = memoryLedger();
    const make = vi.fn(async () => ok);
    expect((await ledger.settle(id(1), ""))?.state).toBe("called_off");
    expect(await once(ledger, tagOf(1, 20_000), about, make)).toEqual({
      state: "called_off",
    });
    expect(make).not.toHaveBeenCalled();
  });

  it("not made over a newer change to the same thing", async () => {
    const ledger = memoryLedger();
    const make = vi.fn(async () => ok);
    await once(ledger, tagOf(1), about, async () => ok);
    const old = tagOf(2, 60_000);
    expect(await once(ledger, old, about, make)).toEqual({ state: "newer" });
    expect(make).not.toHaveBeenCalled();
    const elsewhere = { field: "archived", subjects: ["b2"] };
    expect((await once(ledger, tagOf(3, 60_000), elsewhere, make)).state).toBe("answered");
  });

  it("the browser's own clock decides, however slow the first request was", async () => {
    let now = 1_000_000;
    const ledger = memoryLedger("", () => now);
    const phone = (n: number, madeAt: number, age: number) =>
      once(ledger, tagOf(n, age, { source: "phone", madeAt }), about, async () => ok);
    // Archive took 5 seconds to arrive; its Undo, made 1 second later, was quick.
    now += 5000;
    expect((await phone(1, 500, 0)).state).toBe("answered");
    expect((await phone(2, 1500, 4000)).state).toBe("answered");
    // A late copy of something older still isn't made.
    expect((await phone(3, 400, 0)).state).toBe("newer");
  });

  it("of several bookmarks, only the ones changed again since are left alone", async () => {
    const ledger = memoryLedger();
    await once(ledger, tagOf(1), about, async () => ok);
    const make = vi.fn(async () => ok);
    const several = { field: "archived", subjects: ["b1", "b2"] };
    expect(await once(ledger, tagOf(2, 60_000), several, make)).toEqual({
      state: "answered",
      result: ok,
      left: 1,
    });
    expect(make).toHaveBeenCalledWith(["b1"]);
  });

  it("one that broke off is told at once as unsure, and isn't run again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const ledger = memoryLedger();
    const make = vi.fn(async () => Promise.reject(new Error("Cut off")));
    expect(await once(ledger, tagOf(1), about, make)).toEqual({ state: "stuck" });
    expect(await once(ledger, tagOf(1, 2000), about, make)).toEqual({ state: "stuck" });
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("isn't made, or called off, while someone else is signed in", async () => {
    const ledger = memoryLedger("me");
    const make = vi.fn(async () => ok);
    const theirs = tagOf(1, 0, { owner: "someone else" });
    expect(await once(ledger, theirs, about, make)).toEqual({ state: "other_person" });
    expect((await ledger.settle(id(1), "someone else"))?.state).toBe("other_person");
    expect((await once(ledger, tagOf(1, 0, { owner: "me" }), about, make)).state).toBe("answered");
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("not made when the database can't write the id down", async () => {
    const down: Ledger = {
      begin: async () => null,
      finish: async () => false,
      settle: async () => null,
      look: async () => null,
    };
    const make = vi.fn(async () => ok);
    expect(await once(down, tagOf(1), about, make)).toEqual({ state: "unreachable" });
    expect(make).not.toHaveBeenCalled();
  });

  it("tries again to write the answer down", async () => {
    const ledger = memoryLedger();
    const real = ledger.finish.bind(ledger);
    ledger.finish = vi.fn(real).mockResolvedValueOnce(false);
    await once(ledger, tagOf(1), about, async () => ok);
    expect(await ledger.settle(id(1), "")).toEqual({ state: "done", result: ok });
  });

  it("only takes a complete tag", () => {
    expect(readTag(tagOf(1))).toEqual(tagOf(1));
    for (const wrong of [null, "x", {}, tagOf(1, NaN), tagOf(1, 0, { owner: "me" })])
      expect(readTag(wrong)).toBeNull();
  });

  it("only takes real ids", () => {
    expect(isChangeId(id(1))).toBe(true);
    expect(isChangeId("1")).toBe(false);
    expect(isChangeId(undefined)).toBe(false);
  });
});
