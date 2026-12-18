# Shoebox logo

A box lid over a bookmark, with the overlap in a third colour. Why it looks like this, and what was tried and rejected, is in `docs/design-decisions.md` (Logo).

| File | Use |
| --- | --- |
| `shoebox-logo-<set>.svg` | Rounded tile. Store pages, docs, the Vivaldi extension. |
| `shoebox-logo-<set>-square.svg` | Square tile for the Android adaptive icon. Android cuts its own shape (circle, squircle), so the corners must stay square. |

Colour sets: `tomato-mint` (default), `coral-violet`, `tangerine-teal`, `ink-pink`. The colours are also `--logo-*` tokens in `packages/ui/src/styles/tokens.css`. The favicon is `apps/web/app/icon.svg`, and the app uses the `Logo` component from `@shoebox/ui/logo`. `packages/ui/tests/logo.test.ts` checks that all of these keep the same shape and colours, so change them together.

Android notes for when the Android icon is built: Android shows only the middle 72 of the icon's 108 units and keeps a 66-unit safe circle. The lid's top-right corner sits right on that circle, so scale the logo to about 90% inside the adaptive icon foreground to be safe on round icon shapes.
