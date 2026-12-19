import { describe, expect, it } from "vitest";
import { bannerText, shareKey, todayText, type SavedLink } from "../src/already-saved";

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
