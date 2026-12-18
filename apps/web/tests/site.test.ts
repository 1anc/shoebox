import { describe, expect, it } from "vitest";
import { site } from "../app/site";

describe("site", () => {
  it("is called Shoebox", () => {
    expect(site.name).toBe("Shoebox");
  });
});
