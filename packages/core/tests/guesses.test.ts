import { describe, expect, it } from "vitest";
import {
  followGuesses,
  guessOnDevice,
  joinGuesses,
  linkPlace,
  readHabits,
  type GuessTry,
} from "../src/organize/guesses";

describe("the place a link is from, as in the database's link_place()", () => {
  // The same examples as supabase/tests/category-habits.sql.
  it.each([
    ["https://www.theperfectloaf.com/levain", "theperfectloaf.com"],
    ["http://M.Example.com:8080/a?b=1", "example.com"],
    ["https://blog.example.com/a", "blog.example.com"],
    ["https://www.reddit.com/r/HomeLab/comments/1abc23/my_rack/", "r/homelab"],
    ["https://old.reddit.com/r/homelab", "r/homelab"],
    ["https://np.reddit.com/r/homelab/s/AbCd123", "r/homelab"],
    ["https://www.reddit.com/user/someone/comments/1abc23/", "reddit.com"],
    ["https://notreddit.com/r/homelab", "notreddit.com"],
    ["", ""],
  ])("%s", (link, place) => expect(linkPlace(link)).toBe(place));
});

describe("guesses on the device (spec 2.1, Issue #137)", () => {
  const habits = {
    sites: {
      "loaf.example": { bread: 3.33, gear: 1.67 },
      "videos.example": { films: 1.2, music: 1.1 },
      "r/bikes": { cycling: 7, repairs: 4 },
    },
    names: { bread: [["bread"]], coats: [["coat"], ["jacket"]], lab: [["home", "lab"]] },
  };
  const guess = (url: string, title = "") => guessOnDevice({ url, title }, habits);

  it("offers what a known site's pages went in, best first", () => {
    expect(guess("https://www.reddit.com/r/Bikes/comments/1abc23/x/")).toEqual([
      "cycling",
      "repairs",
    ]);
    expect(guess("https://www.loaf.example/1")).toEqual(["bread"]);
  });

  it("offers nothing for a site whose pages go everywhere, or a new one", () => {
    expect(guess("https://videos.example/watch?v=1")).toEqual([]);
    expect(guess("https://new.example/", "Qwyx")).toEqual([]);
    expect(guess("https://constructor/", "")).toEqual([]);
    expect(guess("", "")).toEqual([]);
  });

  it("offers a category whose whole name is in the title or address", () => {
    expect(guess("https://new.example/", "Warm jackets for winter")).toEqual(["coats"]);
    expect(guess("https://new.example/easy-breads")).toEqual(["bread"]);
    expect(guess("https://new.example/", "My home")).toEqual([]);
    expect(guess("https://new.example/", "A lab at home")).toEqual(["lab"]);
  });

  it("offers nothing without a copy, or with one from before", () => {
    expect(guessOnDevice({ url: "https://loaf.example/1", title: "" }, null)).toEqual([]);
    expect(readHabits(undefined)).toBeNull();
    expect(readHabits({ recent: [], biggest: [], sites: {} })).toBeNull();
    expect(readHabits(habits)).toEqual(habits);
  });

  it("later guesses join after the ones shown, up to 4", () => {
    expect(joinGuesses(["a", "b"], ["c", "a", "d", "e"])).toEqual(["a", "b", "c", "d"]);
    expect(joinGuesses([], [])).toEqual([]);
  });
});

describe("asking Shoebox while the sheet is open", () => {
  async function follow(tries: GuessTry[]) {
    const told: unknown[] = [];
    const waits: number[] = [];
    let asked = 0;
    await new Promise<void>((finished) => {
      followGuesses(
        async () => tries[Math.min(asked++, tries.length - 1)]!,
        (state, categories) => {
          told.push(categories ? [state, categories] : [state]);
          if (state !== "looking") finished();
        },
        async (ms) => void waits.push(ms),
      );
    });
    return { told, waits, asked };
  }
  const reading = { categories: ["a"], settled: false };

  it("waits for the save, then asks until the page is read", async () => {
    const got = await follow([
      "unsent",
      "unsent",
      reading,
      { categories: ["a", "b"], settled: true },
    ]);
    expect(got.told).toEqual([
      ["looking", ["a"]],
      ["done", ["a", "b"]],
    ]);
    expect(got.asked).toBe(4);
  });

  it("gives up: a page that is never read, a save that never leaves, an error", async () => {
    const slow = await follow([reading]);
    expect(slow.told.at(-1)).toEqual(["done", ["a"]]);
    expect(slow.asked).toBe(6);
    expect((await follow(["unsent"])).told).toEqual([["stopped"]]);
    const broken = await follow(["failed"]);
    expect(broken.told).toEqual([["stopped"]]);
    expect(broken.asked).toBe(3);
  });

  it("stops when the sheet closes", async () => {
    let asked = 0;
    const stop = followGuesses(
      async () => (asked++, "unsent"),
      () => {},
      () => new Promise((done) => setTimeout(done, 1)),
    );
    await new Promise((done) => setTimeout(done, 10));
    stop();
    const before = asked;
    await new Promise((done) => setTimeout(done, 20));
    expect(asked).toBeLessThanOrEqual(before + 1);
  });
});
