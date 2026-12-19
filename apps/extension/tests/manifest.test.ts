import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DEFAULT_ADDRESS } from "../src/lib/session";

// The browser's own first item in the toolbar button's right-click menu
// ("Shoebox") opens homepage_url. Without it, it goes to the Chrome Web Store
// (design decision 2026-12-19, 200-vivaldi-extension).
describe("manifest", () => {
  const manifest = JSON.parse(
    readFileSync(new URL("../public/manifest.json", import.meta.url), "utf8"),
  ) as { homepage_url?: string };

  it("points the browser's own Shoebox menu item at Shoebox", () => {
    expect(manifest.homepage_url).toBe(`${DEFAULT_ADDRESS}/`);
  });
});
