import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCsv } from "../src/import/csv";
import {
  AUTOMATION_TAG,
  countsPerCategory,
  keptTags,
  planImport,
  readRaindropExport,
  splitFolder,
  unwrapSuspended,
  type ImportPlan,
  type RaindropRow,
} from "../src/import/raindrop";

const fixture = (name: string) =>
  readFileSync(new URL(`../../../tests/fixtures/raindrop/${name}`, import.meta.url), "utf8");

function read(name: string): RaindropRow[] {
  const result = readRaindropExport(fixture(name));
  if (!result.ok) throw new Error(result.error);
  return result.rows;
}

const csvRows = read("raindrop-sample.csv");
const htmlRows = read("raindrop-sample.html");
const plan = planImport(csvRows);
const base = csvRows[0]!;
const byTitle = (p: ImportPlan, title: string) => p.items.find((i) => i.title === title)!;

describe("CSV reader", () => {
  it("handles quotes, commas, doubled quotes and line breaks in fields", () => {
    expect(readCsv('a,b\n"x, ""y""","line 1\r\nline 2"\r\n')).toEqual([
      ["a", "b"],
      ['x, "y"', "line 1\r\nline 2"],
    ]);
  });
});

describe("reading Raindrop's export (spec 8.1)", () => {
  it("finds every bookmark in the CSV and the HTML", () => {
    expect(csvRows).toHaveLength(19);
    expect(htmlRows).toHaveLength(19);
  });

  it("refuses a file that isn't a Raindrop export", () => {
    const result = readRaindropExport("name,link\nx,https://example.com\n");
    expect(result.ok).toBe(false);
  });

  it("splits collection paths only on ' / ', and Unsorted means none", () => {
    expect(splitFolder("Apps / Notes/PKM alt")).toEqual(["Apps", "Notes/PKM alt"]);
    expect(splitFolder("Travel / Trips / Norway")).toEqual(["Travel", "Trips", "Norway"]);
    expect(splitFolder("Unsorted")).toEqual([]);
  });

  it("keeps multi-line notes, quoted titles and excerpts exactly", () => {
    const quoted = csvRows.find((r) => r.raindropId === "1000000002")!;
    expect(quoted.title).toBe('Example "quoted" title, with a comma');
    expect(quoted.excerpt).toContain("\nSecond line of the excerpt, with a comma.");
    const noted = csvRows.find((r) => r.raindropId === "1000000012")!;
    expect(noted.note).toBe(
      'Ask this, word for word:\n\n"Is there a budget, or a range, for this role?"\n- point one\n- point two',
    );
  });

  it("splits highlights on the 'Highlight:' marker, not on blank lines", () => {
    const texts = (rows: RaindropRow[]) =>
      rows.find((r) => r.title === "Thread with several highlights")!.highlights.map((h) => h.text);
    const expected = [
      "City one\n\nA highlight that itself contains a blank line.",
      "City two",
      "Contains the word Highlight: inside the text",
    ];
    expect(texts(csvRows)).toEqual(expected);
    expect(texts(htmlRows)).toEqual(expected);
  });

  it("reads the same links, dates, folders and stars from the HTML as from the CSV", () => {
    const key = (r: RaindropRow) =>
      [r.url, r.folder.join("/"), r.created.slice(0, 19), r.favorite, r.tags.join(",")].join("|");
    expect(htmlRows.map(key).sort()).toEqual(csvRows.map(key).sort());
  });
});

describe("planning the import (spec 8.0, 8.1)", () => {
  it("gives every row exactly one outcome (IMP-5)", () => {
    const { rows, toImport, sameLinkInFile, skipped } = plan.counts;
    expect(toImport + sameLinkInFile + skipped).toBe(rows);
    // One link twice, and one Reddit post saved twice with different link forms (Issue #61).
    expect(plan.counts).toMatchObject({ rows: 19, toImport: 17, sameLinkInFile: 2, skipped: 0 });
  });

  it("puts Unsorted bookmarks in the Inbox", () => {
    expect(byTitle(plan, "Oldest bookmark").category).toEqual([]);
    expect(plan.counts.inbox).toBe(3);
  });

  it("keeps the collection path and merges the two 'Self / Health' collections", () => {
    expect(byTitle(plan, "Three-level category bookmark").category).toEqual([
      "Travel",
      "Trips",
      "Norway",
    ]);
    const health = plan.categories.filter((c) => c.join(" / ") === "Self / Health");
    expect(health).toHaveLength(1);
    expect(countsPerCategory(plan).get("Self / Health")).toBe(2);
    // Parents come before their children, so they can be made in order.
    const names = plan.categories.map((c) => c.join(" / "));
    expect(names.indexOf("Travel")).toBeLessThan(names.indexOf("Travel / Trips"));
    expect(names.indexOf("Travel / Trips")).toBeLessThan(names.indexOf("Travel / Trips / Norway"));
  });

  it("is the same plan from the HTML as from the CSV, apart from Raindrop's ids", () => {
    const htmlPlan = planImport(htmlRows);
    expect(htmlPlan.counts).toEqual(plan.counts);
    expect(htmlPlan.categories.map((c) => c.join(" / ")).sort()).toEqual(
      plan.categories.map((c) => c.join(" / ")).sort(),
    );
  });

  it("keeps the original saved date", () => {
    expect(byTitle(plan, "Oldest bookmark").saved_at).toBe("2019-05-28T17:20:03.893Z");
  });

  it("cleans tracking codes from links but keeps the original", () => {
    const item = byTitle(plan, 'Example "quoted" title, with a comma');
    expect(item.url).toBe("https://example.com/articles/quoted-title?id=7");
    expect(item.original_url).toContain("utm_source=newsletter");
    expect(item.description).toContain("First paragraph of the excerpt.");
  });

  it("merges a link that appears twice in the file into the first one", () => {
    expect(byTitle(plan, "Exact duplicate B").same_link_as).toBe(
      byTitle(plan, "Exact duplicate A").row,
    );
  });

  it("replaces automation tags with 'via IFTTT' and drops date tags (the owner, 2026-12-14)", () => {
    expect(keptTags(["IFTTT", "reddit exampleuser"])).toEqual([AUTOMATION_TAG]);
    // A "reddit <name>" tag without IFTTT next to it is the owner's own tag.
    expect(keptTags(["reddit exampleuser"])).toEqual(["reddit exampleuser"]);
    expect(keptTags(["October 17 2023", "ai"])).toEqual(["ai"]);
    expect(byTitle(plan, 'Example "quoted" title, with a comma').tags).toEqual([
      "ai",
      "opensource",
    ]);
  });

  it("finds the real link inside a suspended-tab link", () => {
    expect(
      unwrapSuspended(
        "chrome-extension://abc/suspended.html#ttl=Title&pos=0&uri=https://example.com/a?b=1",
      ),
    ).toBe("https://example.com/a?b=1");
    expect(unwrapSuspended("https://example.com/")).toBe("https://example.com/");
  });

  it("skips rows with no usable link, with a reason, and reports bad dates", () => {
    const rows: RaindropRow[] = [
      { ...base, row: 1, raindropId: "1", url: "" },
      { ...base, row: 2, raindropId: "2", url: "javascript:alert(1)" },
      { ...base, row: 3, raindropId: "3", url: "https://ok.example.com/", created: "soon" },
      { ...base, row: 4, raindropId: "3", url: "https://ok.example.com/" },
    ];
    const p = planImport(rows);
    expect(p.items.map((i) => i.action)).toEqual(["skip", "skip", "import", "skip"]);
    expect(p.items[3]!.reason).toBe("Same Raindrop bookmark as row 3");
    expect(p.items[2]!.saved_at).toBeNull();
    expect(p.problems.map((x) => x.row)).toEqual([1, 2, 3, 4]);
  });

  it("joins collections that differ only in capitals, and says so", () => {
    const p = planImport([
      {
        ...base,
        row: 1,
        raindropId: "1",
        url: "https://a.example.com/",
        folder: ["Code", "No Code"],
      },
      {
        ...base,
        row: 2,
        raindropId: "2",
        url: "https://b.example.com/",
        folder: ["Code", "No code"],
      },
    ]);
    expect(p.items[1]!.category).toEqual(["Code", "No Code"]);
    expect(p.categories).toHaveLength(2);
    expect(countsPerCategory(p).get("Code / No Code")).toBe(2);
    expect(p.problems[0]!.message).toContain("differ only in capitals");
  });

  it("folds collections deeper than 3 levels into the third, and says so", () => {
    const p = planImport([{ ...base, folder: ["A", "B", "C", "D"] }]);
    expect(p.items[0]!.category).toEqual(["A", "B", "C / D"]);
    expect(p.problems[0]!.message).toContain("deeper than 3 levels");
  });
});
