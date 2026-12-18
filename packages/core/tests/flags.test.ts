import { describe, expect, it } from "vitest";
import { appEnvironment, type Flag, flags, valueIn } from "../src/flags";

const example: Flag = {
  description: "An example switch for these tests.",
  issue: 1,
  previewDefault: true,
};

describe("feature switches", () => {
  it("are always off in live", () => {
    expect(valueIn(example, "production")).toBe(false);
  });

  it("use their preview default in previews and locally", () => {
    expect(valueIn(example, "preview")).toBe(true);
    expect(valueIn(example, "development")).toBe(true);
    expect(valueIn({ ...example, previewDefault: false }, "preview")).toBe(false);
  });

  it("each name an Issue and say what they change", () => {
    for (const flag of Object.values(flags) as Flag[]) {
      expect(flag.issue).toBeGreaterThan(0);
      expect(flag.description.length).toBeGreaterThan(20);
    }
  });

  it("read Vercel's environment name", () => {
    expect(appEnvironment("production")).toBe("production");
    expect(appEnvironment("preview")).toBe("preview");
    expect(appEnvironment(undefined)).toBe("development");
  });
});
