import { describe, expect, it, vi } from "vitest";
import { isChangeId, memoryLedger, once, type Ledger } from "../lib/changes/once";

const id = (n: number) => `30000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const about = { field: "archived", subjects: ["b1"] };
const ok = { ok: true };

describe("a change is made at most once (Issue #168)", () => {
  it("made once when it is sent again, with the first answer", async () => {
    const ledger = memoryLedger();
    const make = vi.fn(async () => ok);
    const tag = { id: id(1), age: 0 };
    expect(await once(ledger, tag, about, make)).toEqual({ state: "answered", result: ok });
    expect(await once(ledger, tag, about, make)).toEqual({ state: "answered", result: ok });
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("not made a second time while the first copy is still running", async () => {
    const ledger = memoryLedger();
    let finish = () => {};
    const make = vi.fn(() => new Promise<object>((done) => (finish = () => done(ok))));
    const slow = once(ledger, { id: id(1), age: 0 }, about, make);
    expect(await once(ledger, { id: id(1), age: 9000 }, about, make)).toEqual({ state: "running" });
    finish();
    await slow;
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("not made when it arrives after the app called it off", async () => {
    const ledger = memoryLedger();
    const make = vi.fn(async () => ok);
    expect((await ledger.settle(id(1)))?.state).toBe("called_off");
    expect(await once(ledger, { id: id(1), age: 20_000 }, about, make)).toEqual({
      state: "called_off",
    });
    expect(make).not.toHaveBeenCalled();
  });

  it("not made over a newer change to the same thing", async () => {
    const ledger = memoryLedger();
    const make = vi.fn(async () => ok);
    await once(ledger, { id: id(1), age: 0 }, about, async () => ok);
    const old = { id: id(2), age: 60_000 };
    expect(await once(ledger, old, about, make)).toEqual({ state: "newer" });
    expect(make).not.toHaveBeenCalled();
    const elsewhere = { field: "archived", subjects: ["b2"] };
    expect((await once(ledger, { ...old, id: id(3) }, elsewhere, make)).state).toBe("answered");
  });

  it("not made when the database can't write the id down", async () => {
    const down: Ledger = {
      begin: async () => null,
      finish: async () => false,
      settle: async () => null,
    };
    const make = vi.fn(async () => ok);
    expect(await once(down, { id: id(1), age: 0 }, about, make)).toEqual({ state: "unreachable" });
    expect(make).not.toHaveBeenCalled();
  });

  it("tries again to write the answer down", async () => {
    const ledger = memoryLedger();
    const real = ledger.finish.bind(ledger);
    ledger.finish = vi.fn(real).mockResolvedValueOnce(false);
    await once(ledger, { id: id(1), age: 0 }, about, async () => ok);
    expect(await ledger.settle(id(1))).toEqual({ state: "done", result: ok });
  });

  it("only takes real ids", () => {
    expect(isChangeId(id(1))).toBe(true);
    expect(isChangeId("1")).toBe(false);
    expect(isChangeId(undefined)).toBe(false);
  });
});
