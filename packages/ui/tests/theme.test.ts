import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "@tailwindcss/node";
import { describe, expect, it } from "vitest";

const styles = join(dirname(fileURLToPath(import.meta.url)), "../src/styles");
const tokens = readFileSync(join(styles, "tokens.css"), "utf8");

/** Builds the CSS Tailwind would make for these class names. */
async function cssFor(classes: string[]) {
  const css = readFileSync(join(styles, "globals.css"), "utf8");
  const compiler = await compile(css, { base: styles, onDependency: () => {} });
  return compiler.build(classes);
}

describe("tokens.css", () => {
  it("has exactly the five icon sizes from design-decisions.md", () => {
    const sizes = [...tokens.matchAll(/--icon-(xs|sm|md|lg|xl|[\w-]+):\s*(\d+)px/g)].map(
      (m) => `${m[1]}=${m[2]}`,
    );
    expect(sizes).toEqual(["xs=12", "sm=14", "md=16", "lg=20", "xl=40"]);
  });

  it("uses the chosen fonts", () => {
    expect(tokens).toMatch(/--font-sans: "Hanken Grotesk Variable"/);
    expect(tokens).toMatch(/--font-display: "Literata Variable"/);
    expect(tokens).toMatch(/--font-mono: "Geist Mono Variable"/);
  });

  it("uses only the three font weights", () => {
    const weights = [...tokens.matchAll(/--weight-(\w+):\s*(\d+)/g)].map((m) => m[2]);
    expect(weights).toEqual(["400", "500", "600"]);
  });

  it("uses the logo's deep green as the accent (design-decisions.md, 2026-12-14)", () => {
    expect(tokens).toMatch(/--brand-hue: 165;/);
    expect(tokens).toMatch(/--brand-chroma: 0\.11;/);
    expect(tokens).toMatch(/--accent: light-dark\(var\(--brand-600\), var\(--brand-400\)\)/);
  });
});

describe("Tailwind theme", () => {
  it("turns token names into classes", async () => {
    const css = await cssFor([
      "bg-primary",
      "text-ink-3",
      "p-space-3",
      "type-meta",
      "size-icon-md",
    ]);
    expect(css).toContain("var(--accent)");
    expect(css).toContain("var(--ink-3)");
    expect(css).toContain("var(--space-3)");
    expect(css).toContain("var(--type-meta)");
    expect(css).toContain("var(--icon-md)");
  });

  it("has no colours, fonts or sizes outside the tokens", async () => {
    const css = await cssFor([
      "bg-red-500",
      "text-blue-600",
      "font-serif",
      "text-5xl",
      "shadow-2xl",
    ]);
    for (const cls of ["bg-red-500", "text-blue-600", "font-serif", "text-5xl", "shadow-2xl"]) {
      expect(css).not.toContain(`.${cls}`);
    }
  });

  it("gives shadcn's size names the token values", async () => {
    const css = await cssFor(["text-sm", "rounded-md", "rounded-lg", "shadow-xs"]);
    expect(css).toMatch(/\.text-sm\s*{[^}]*var\(--text-md\)/);
    expect(css).toMatch(/\.rounded-md\s*{[^}]*var\(--radius-md\)/);
    expect(css).toMatch(/\.rounded-lg\s*{[^}]*var\(--radius\)/);
    expect(css).toMatch(/\.shadow-xs\s*{[^}]*var\(--shadow-1\)/);
  });
});
