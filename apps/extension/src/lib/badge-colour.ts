import tokens from "@shoebox/ui/tokens.css?raw";

/**
 * The toolbar mark's colour, worked out from the design system's brand
 * dials in tokens.css (pattern 7), because the browser's badge can't read
 * CSS. Matches --brand-600, the accent in light mode.
 */
export function badgeColour(css: string = tokens): string {
  const hue = Number(/--brand-hue:\s*([\d.]+)/.exec(css)?.[1] ?? NaN);
  const chroma = Number(/--brand-chroma:\s*([\d.]+)/.exec(css)?.[1] ?? NaN);
  const lightness = Number(/--brand-600:\s*oklch\(([\d.]+)%/.exec(css)?.[1] ?? NaN) / 100;
  if ([hue, chroma, lightness].some(Number.isNaN)) throw new Error("tokens.css has no brand dials");
  return oklchToHex(lightness, chroma, hue);
}

/** OKLCH to sRGB (Björn Ottosson's formulas), clipped to what a screen can show. */
export function oklchToHex(l: number, c: number, h: number): string {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1,
    -1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1,
    -0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1,
  ];
  return `#${linear
    .map((x) => {
      const v = Math.min(1, Math.max(0, x));
      const srgb = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
      return Math.round(srgb * 255)
        .toString(16)
        .padStart(2, "0");
    })
    .join("")}`;
}
