import { describe, expect, it } from "vitest";
import {
  bannerText,
  shareKey,
  todayText,
  waitingMatch,
  type SavedLink,
  type WaitingSave,
} from "../src/already-saved";

const link: SavedLink = {
  key: "en.wikipedia.org/wiki/bread",
  id: "b1",
  savedAt: "2025-03-03T10:00:00Z",
  saves: 2,
  categories: [],
  note: "",
};
const now = new Date("2026-12-18T19:00:00Z");

describe("Already saved (spec 2.1, SAVE-4)", () => {
  it("finds a share by the same key Shoebox uses, tracking codes and all", () => {
    expect(shareKey("Bread https://www.en.wikipedia.org/wiki/Bread/?utm_source=x", "Bread")).toBe(
      shareKey("https://en.wikipedia.org/wiki/Bread", ""),
    );
    expect(shareKey("Just a thought", "")).toBeNull();
  });

  it("says when it was first saved and how often, counting this save", () => {
    expect(bannerText(link, now, "UTC")).toBe(
      "Already saved · first on 3 Mar 2025 · saved 3 times",
    );
    expect(bannerText({ ...link, savedAt: "2026-01-05T10:00:00Z", saves: 1 }, now, "UTC")).toBe(
      "Already saved · first on 5 Jan · saved 2 times",
    );
  });

  it("dates the note line in the phone's own time", () => {
    expect(todayText(new Date("2026-12-18T23:30:00Z"), "Europe/Paris")).toBe("19 Dec 2026");
  });
});

describe("a link shared earlier while offline counts as saved (#7)", () => {
  const waiting: WaitingSave[] = [
    {
      text: "https://en.wikipedia.org/wiki/Bread?utm_source=x",
      subject: "",
      createdAt: Date.parse("2026-12-18T08:00:00Z"),
      categories: ["c1"],
      note: "for the weekend",
    },
    {
      text: "Look https://en.wikipedia.org/wiki/Bread",
      subject: "Bread",
      createdAt: Date.parse("2026-12-18T09:00:00Z"),
      categories: ["c2", "c1"],
      note: "",
    },
    { text: "https://example.com/other", subject: "", createdAt: 0, categories: [], note: "" },
  ];

  it("matches by the same key, with no bookmark id yet", () => {
    const key = shareKey("https://en.wikipedia.org/wiki/Bread", "")!;
    const found = waitingMatch(key, waiting)!;
    expect(found.id).toBe("");
    expect(found.saves).toBe(2);
    expect(found.savedAt).toBe("2026-12-18T08:00:00.000Z");
    expect(found.categories).toEqual(["c1", "c2"]);
    expect(found.note).toBe("for the weekend");
  });

  it("finds nothing for a link not waiting on the phone", () => {
    expect(waitingMatch("example.com/nothing", waiting)).toBeNull();
    expect(waitingMatch("en.wikipedia.org/wiki/bread", [])).toBeNull();
  });
});
