import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const paths = (text: string, attribute: string) =>
  [...text.matchAll(new RegExp(`${attribute}="([^"]+)"`, "g"))].map((m) => m[1] ?? "");

describe("the Android app icon (design/logo/README.md)", () => {
  const svg = read("../../../design/logo/shoebox-logo-tomato-mint-square.svg");
  const icon = read("../android/app/src/main/res/drawable/ic_launcher_foreground.xml");

  it("uses the logo's own shapes", () => {
    const logo = new Set(paths(svg, " d"));
    const android = paths(icon, "android:pathData");
    expect(android.length).toBe(4); // box, lid, the clip and the overlap
    for (const shape of android) expect(logo.has(shape)).toBe(true);
  });

  it("uses the logo's own colours", () => {
    const logo = paths(svg, "fill").map((c) => c.toLowerCase());
    const android = paths(icon, "android:fillColor").map((c) => c.toLowerCase());
    for (const colour of android) expect(logo).toContain(colour);
    const tile = read("../android/app/src/main/res/values/ic_launcher_background.xml");
    expect(tile.toLowerCase()).toContain(logo[0]);
  });
});
