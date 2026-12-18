import { describe, expect, it } from "vitest";
import { saveTime } from "../app/library/save-history-format";

describe("Save history times (spec 2.1)", () => {
  const now = new Date("2026-12-15T10:00:00Z");

  it("show day, month and time, in the viewer's time zone", () => {
    expect(saveTime("2026-12-15T07:12:00Z", now, "Europe/Paris")).toBe("15 Dec, 08:12");
  });

  it("add the year for saves from another year", () => {
    expect(saveTime("2019-01-02T07:12:00Z", now, "Europe/Paris")).toBe("2 Jan 2019, 08:12");
  });

  it("use the viewer's year at New Year", () => {
    // 31 Dec 23:30 UTC is already 1 Jan in Paris.
    const newYear = new Date("2027-01-01T08:00:00Z");
    expect(saveTime("2026-12-31T23:30:00Z", newYear, "Europe/Paris")).toBe("1 Jan, 00:30");
  });
});
