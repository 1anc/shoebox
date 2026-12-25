import { describe, expect, it } from "vitest";

// The save sheet's line to the phone side (src/sheet-bridge.ts), with a stand-in phone.
describe("the save sheet's bridge (spec 2.1)", () => {
  it("reads the start, keeps every change, and gets created categories back", async () => {
    const calls: string[][] = [];
    let guess: object = { none: "unsent" };
    const win: Record<string, unknown> = {};
    win.ShoeboxSheet = {
      start: () =>
        JSON.stringify({
          kind: "link",
          title: "t",
          connected: true,
          categories: [],
          suggested: [],
        }),
      update: (p: string) => calls.push(["update", p]),
      done: () => calls.push(["done"]),
      cancel: () => calls.push(["cancel"]),
      guesses: (id: string) =>
        setTimeout(() =>
          (win.shoeboxGuessed as (a: string, b: string) => void)(id, JSON.stringify(guess)),
        ),
      create: (name: string, parent: string, id: string) => {
        calls.push(["create", name, parent]);
        setTimeout(() => (win.shoeboxCreated as (a: string, b: string) => void)(id, '{"id":"c1"}'));
      },
    };
    (globalThis as { window?: unknown }).window = win;
    const { sheet } = await import("../src/sheet-bridge");

    expect(sheet.start()?.title).toBe("t");
    sheet.update({ categoryIds: ["a"], note: "hi" });
    expect(calls.at(-1)).toEqual(["update", '{"categoryIds":["a"],"note":"hi"}']);
    await expect(sheet.create("Bread", null)).resolves.toEqual({ id: "c1" });
    expect(calls.at(-1)).toEqual(["create", "Bread", ""]);

    // Guesses: not yet while the save is on its way, then the categories that fit.
    await expect(sheet.guesses()).resolves.toBe("unsent");
    guess = { ok: true, categories: ["c1"], settled: false };
    await expect(sheet.guesses()).resolves.toEqual({ categories: ["c1"], settled: false });
  });
});
