import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/* The logo lives in three places: the React component, the favicon and the
   master files in design/logo/. These checks keep them the same shape and
   colours (design-decisions.md, Logo). */
const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const component = read("packages/ui/src/logo.tsx");
const tokens = read("packages/ui/src/styles/tokens.css");
const shape = (src: string, name: "BOX" | "LID") =>
  src.match(new RegExp(`const ${name} =\\s*"([^"]+)"`))?.[1];
const paths = (svg: string) => [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);

const sets = {
  "tomato-mint": "mint",
  "coral-violet": "violet",
  "tangerine-teal": "teal",
  "ink-pink": "pink",
} as const;

describe("logo", () => {
  const box = shape(component, "BOX");
  const lid = shape(component, "LID");

  it("favicon and master files use the component's shape", () => {
    expect(box).toBeTruthy();
    expect(lid).toBeTruthy();
    const files = [
      "apps/web/app/icon.svg",
      ...Object.keys(sets).flatMap((k) => [
        `design/logo/shoebox-logo-${k}.svg`,
        `design/logo/shoebox-logo-${k}-square.svg`,
      ]),
    ];
    for (const file of files) {
      expect(paths(read(file)), file).toEqual([box, box, lid, lid]);
    }
  });

  it("master files use the colours in tokens.css", () => {
    for (const [file, token] of Object.entries(sets)) {
      const svg = read(`design/logo/shoebox-logo-${file}.svg`);
      const fills = [...svg.matchAll(/fill="(#[0-9a-f]{6})"/g)].map((m) => m[1]);
      const expected = ["tile", "box", "lid", "overlap"].map(
        (part) => tokens.match(new RegExp(`--logo-${token}-${part}: (#[0-9a-f]{6})`))?.[1],
      );
      expect(fills, file).toEqual(expected);
    }
  });

  it("the favicon and the app use the default set, Tomato on mint", () => {
    expect(read("apps/web/app/icon.svg")).toBe(read("design/logo/shoebox-logo-tomato-mint.svg"));
    expect(tokens).toMatch(/--logo-tile: var\(--logo-mint-tile\)/);
  });
});
