/**
 * Design system rule (architecture pattern 7): no one-off colours or sizes.
 * Every colour and size comes from packages/ui/src/styles/tokens.css.
 *
 * Blocks, in our own code:
 * - Tailwind "arbitrary values" with a raw colour or size, such as
 *   bg-[#fff], p-[13px] or text-[0.9rem]. Use a token class instead
 *   (bg-surface, p-space-3, type-small).
 * - A raw colour or size inside style={{ ... }}.
 * - shadcn's solid red button (<Button variant="destructive">). Use
 *   DangerButton from @shoebox/ui/shoebox/danger-button: outlined with red
 *   text, or solid red only with `final` (design-decisions.md, 2026-12-14).
 *
 * The copied shadcn/ui files are left out: they are never edited.
 */
const arbitraryValue = /(^|[\s:])[\w-]*-\[(#|-?\d|rgb|hsl|oklch|color-mix|calc\(\s*\d)/;
const rawStyleValue = /^(#[0-9a-f]{3,8}|-?\d*\.?\d+(px|rem|em|vh|vw|%)|(rgb|hsl|oklch)a?\(.*)$/i;

const message =
  "Use a design token (packages/ui tokens.css) instead of a raw colour or size. See docs/architecture.md, pattern 7.";

export const designRules = {
  rules: {
    "no-restricted-syntax": [
      "error",
      { selector: `Literal[value=${arbitraryValue}]`, message },
      { selector: `TemplateElement[value.raw=${arbitraryValue}]`, message },
      {
        selector: `JSXAttribute[name.name='style'] Property > Literal[value=${rawStyleValue}]`,
        message,
      },
      {
        selector: `JSXOpeningElement[name.name='Button'] > JSXAttribute[name.name='variant'][value.value='destructive']`,
        message:
          "Use DangerButton (@shoebox/ui/shoebox/danger-button) for red buttons: outlined by default, solid red only with `final`. See docs/design-decisions.md.",
      },
    ],
  },
};
