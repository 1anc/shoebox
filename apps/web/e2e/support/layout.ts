import { expect, type Locator } from "@playwright/test";

type Box = { x: number; y: number; width: number; height: number };

/**
 * Fails when controls inside `area` overlap each other, stick out of it, or
 * are cut off by the screen's edge: the problems a screenshot shows at once
 * but a feature test misses. Run it at every screen width a screen is used at.
 */
export async function expectNoOverlaps(area: Locator) {
  const found = await area.evaluate((root) => {
    const seen = (el: Element) => {
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.visibility !== "hidden" && s.display !== "none" && r.width > 0 && r.height > 0;
    };
    const controls = [
      ...root.querySelectorAll(
        "button, a[href], input, textarea, select, [role=button], [role=menuitem], [role=status], [role=alert], h2, h3, p, label > span",
      ),
    ].filter(seen);
    const named = (el: Element) =>
      el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 40) || el.tagName;
    // Text (headings, status lines) counts only as wide as its words, not
    // the full row a heading takes up.
    const texty = (el: Element) =>
      /^(H2|H3|SPAN|P)$/.test(el.tagName) || el.matches("[role=status], [role=alert]");
    const rect = (el: Element) => {
      let r = el.getBoundingClientRect();
      if (texty(el)) {
        const range = document.createRange();
        range.selectNodeContents(el);
        // Words cut off with "…" count only as far as they show.
        const words = range.getBoundingClientRect();
        const x = Math.max(words.x, r.x);
        const right = Math.min(words.right, r.right);
        r = new DOMRect(x, words.y, Math.max(0, right - x), words.height);
      }
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    return {
      area: rect(root),
      screen: { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight },
      controls: controls.map((el) => ({
        name: named(el),
        box: rect(el),
        // Nested ones (a × inside a chip) may overlap their own parent.
        nest: controls.flatMap((o, i) =>
          o !== el && (o.contains(el) || el.contains(o)) ? [i] : [],
        ),
      })),
    };
  });

  const within = (b: Box, outer: Box) =>
    b.x >= outer.x - 1 &&
    b.y >= outer.y - 1 &&
    b.x + b.width <= outer.x + outer.width + 1 &&
    b.y + b.height <= outer.y + outer.height + 1;
  const overlap = (a: Box, b: Box) =>
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;

  const problems: string[] = [];
  for (const c of found.controls) {
    if (!within(c.box, found.area)) problems.push(`"${c.name}" sticks out of its box`);
    if (!within(c.box, found.screen)) problems.push(`"${c.name}" is cut off by the screen`);
  }
  if (!found.controls.length) problems.push("nothing to check: no controls found");
  found.controls.forEach((a, i) => {
    for (const [j, b] of found.controls.entries()) {
      if (j <= i || a.nest.includes(j)) continue;
      if (overlap(a.box, b.box)) problems.push(`"${a.name}" overlaps "${b.name}"`);
    }
  });
  expect(problems, "layout problems").toEqual([]);
}

/** Narrow phone, unfolded foldable, half a laptop screen, full desktop. */
export const WIDTHS = [
  { name: "narrow phone", width: 360, height: 740 },
  { name: "unfolded foldable", width: 840, height: 700 },
  { name: "half-width window", width: 640, height: 800 },
  { name: "desktop", width: 1440, height: 900 },
] as const;
