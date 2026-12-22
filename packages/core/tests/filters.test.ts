import { describe, expect, it } from "vitest";
import {
  countFilters,
  dateLabel,
  filterParams,
  isDateFilter,
  noFilters,
  readFilters,
  readSort,
  safeTimeZone,
  takeShortcuts,
  toDatabaseFilters,
} from "../src/search/filters";

const FOOD = "00000000-0000-4000-8000-00000000f001";
const RYE = "00000000-0000-4000-8000-00000000a001";

describe("filters in the page address (spec 5.2)", () => {
  it("reads every kind of filter", () => {
    const f = readFilters(
      new URLSearchParams(
        `cat=${FOOD}&type=video&type=reddit&site=r/homelab&date=week&favorite=1&notes=1&needs=1&archived=1&tag=${RYE}&tag=x;drop`,
      ),
    );
    expect(f).toEqual({
      categories: [FOOD],
      types: ["video", "reddit"],
      sites: ["r/homelab"],
      date: "week",
      favorite: true,
      notes: true,
      needs: true,
      archived: true,
      tags: [RYE],
    });
    expect(countFilters(f)).toBe(10);
  });

  it("leaves out what it doesn't understand", () => {
    const f = readFilters({
      type: ["video", "hologram"],
      date: "someday",
      notes: "yes",
      cat: "x;drop",
    });
    expect(f).toEqual({ ...noFilters, types: ["video"] });
  });

  it("writes the same address back, keeping the search words and sort", () => {
    const f = {
      ...noFilters,
      types: ["video" as const],
      date: "2021",
      favorite: true,
      notes: true,
    };
    const p = filterParams(f, { q: "rye", sort: "oldest" });
    expect(p.toString()).toBe("q=rye&type=video&date=2021&favorite=1&notes=1&sort=oldest");
    expect(readFilters(p)).toEqual(f);
    expect(readSort(p)).toBe("oldest");
  });

  it("keeps the shuffle only for Random", () => {
    expect(filterParams(noFilters, { sort: "random", shuffle: "ab" }).toString()).toBe(
      "sort=random&shuffle=ab",
    );
    expect(filterParams(noFilters, { sort: "title", shuffle: "ab" }).toString()).toBe("sort=title");
    expect(readSort({ sort: "sideways" })).toBeNull();
    expect(readSort({ sort: "opened" })).toBe("opened");
  });
});

describe("date filters", () => {
  it("accepts presets, years and real ranges only", () => {
    expect(isDateFilter("today")).toBe(true);
    expect(isDateFilter("2021")).toBe(true);
    expect(isDateFilter("2024-01-01..2024-03-31")).toBe(true);
    expect(isDateFilter("2024-03-31..2024-01-01")).toBe(false);
    expect(isDateFilter("2024-02-30..2024-03-01")).toBe(false);
    expect(isDateFilter("1066")).toBe(false);
  });

  it("names them for their chips", () => {
    expect(dateLabel("week")).toBe("This week");
    expect(dateLabel("2021")).toBe("2021");
    expect(dateLabel("2024-01-01..2024-03-31")).toBe("1 Jan – 31 Mar 2024");
    expect(dateLabel("2023-12-01..2024-01-31")).toBe("1 Dec 2023 – 31 Jan 2024");
    expect(dateLabel("2024-05-04..2024-05-04")).toBe("4 May 2024");
  });
});

describe("typed shortcuts (spec 5.2)", () => {
  it("turns a finished r/Name into a subreddit chip", () => {
    expect(takeShortcuts("r/homelab power", noFilters)).toEqual({
      filters: { ...noFilters, sites: ["r/homelab"] },
      rest: "power",
    });
  });

  it("turns a finished year into a date chip", () => {
    expect(takeShortcuts("sourdough 2021 ", noFilters)).toEqual({
      filters: { ...noFilters, date: "2021" },
      rest: "sourdough ",
    });
  });

  it("waits while the word is still being typed", () => {
    expect(takeShortcuts("sourdough 202", noFilters)).toBeNull();
    expect(takeShortcuts("sourdough 2021", noFilters)).toBeNull();
    expect(takeShortcuts("sourdough 2021", noFilters, true)?.filters.date).toBe("2021");
  });

  it("doesn't add the same subreddit twice", () => {
    const f = { ...noFilters, sites: ["r/Homelab"] };
    expect(takeShortcuts("r/homelab ", f)?.filters.sites).toEqual(["r/Homelab"]);
  });

  it("leaves ordinary words alone", () => {
    expect(takeShortcuts("rye bread 12 ", noFilters)).toBeNull();
  });
});

describe("what the database gets", () => {
  it("passes the place, the time zone and only real category ids", () => {
    const f = { ...noFilters, categories: [FOOD, "food"] };
    expect(toDatabaseFilters(f, { category: FOOD }, "Europe/Paris")).toMatchObject({
      place: FOOD,
      categories: [FOOD],
      tz: "Europe/Paris",
      date: "",
    });
  });

  it("falls back to UTC for an unknown time zone", () => {
    expect(safeTimeZone("Europe/Paris")).toBe("Europe/Paris");
    expect(safeTimeZone("Mars/Olympus")).toBe("UTC");
    expect(safeTimeZone("'; drop")).toBe("UTC");
    expect(safeTimeZone(undefined)).toBe("UTC");
  });
});
