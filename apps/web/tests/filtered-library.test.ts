import { describe, expect, it } from "vitest";
import { filteredLibrary } from "../app/library/filtered-library";

describe("filteredLibrary", () => {
  it("turns the old Favorites and Archive addresses into the filtered Library", () => {
    expect(filteredLibrary({}, "favorite")).toBe("/?favorite=1");
    expect(filteredLibrary({}, "archived")).toBe("/?archived=1");
  });

  it("keeps search words, other filters and the sort", () => {
    expect(
      filteredLibrary({ q: "bread", type: ["article", "video"], sort: "az" }, "archived"),
    ).toBe("/?q=bread&type=article&type=video&sort=az&archived=1");
  });

  it("never sets the filter twice", () => {
    expect(filteredLibrary({ favorite: "1" }, "favorite")).toBe("/?favorite=1");
  });
});
