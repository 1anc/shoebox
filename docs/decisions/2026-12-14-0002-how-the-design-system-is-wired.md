**2026-12-14: How the design system is wired (issue #45).**
- `packages/ui/src/styles/tokens.css` is now the one source of every visual value. It started as a copy of the prototype's tokens.css, with a few additions the shadcn components need (font names of the bundled fonts, a 2px and a 10px radius, two shadows, white and black).
- `globals.css` hands the tokens to Tailwind. Tailwind's own colour palette, fonts, text sizes, weights, radii and shadows are switched off, so only token-backed classes exist (`bg-red-500` does nothing).
- shadcn's class names keep shadcn's proportions but take token values: `text-sm` is 14px, `rounded-md` is 8px, `rounded-lg` is 10px.
- Tailwind's numbered spacing (`p-2`, `h-9`) stays on the plain 4px grid, so the shadcn components keep their sizes (`h-9` is the 36px control). Our own screens use the density-scaled steps (`p-space-3`), which follow the `--density` dial.
- Text on our screens uses the type roles only (`type-body`, `type-meta`, ...).
- The shadcn files are copied from the shadcn GitHub repo, because the shadcn website, where its install tool downloads from, isn't reachable from Claude's cloud sessions. The only change is the import paths, which is what the install tool does itself. The source commit is noted in `packages/ui/src/components/README.md`.
- Lint: an ESLint rule blocks raw colours and sizes in class names and inline styles, and Stylelint does the same in CSS. Both skip tokens.css and the copied shadcn files.
- Our own Shoebox components (chips, tags, the underlined tab bar, the segmented control with flex widths, the search field) come in their own follow-up pull request, so this one stays a plain base.

Why: architecture pattern 7. One file controls the look, and the copied shadcn files never need editing.
