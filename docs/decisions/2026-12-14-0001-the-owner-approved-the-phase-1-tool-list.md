**2026-12-14: The owner approved the Phase 1 tool list.**
- Already in the plan: Next.js, React, TypeScript, Tailwind CSS, shadcn/ui with Radix, Lucide icons (`lucide-react`), and the fonts as Fontsource packages (bundled, so no calls to Google and they work offline).
- New: pnpm workspaces for the one repo, shadcn's small helpers (clsx, tailwind-merge, class-variance-authority, tw-animate-css), ESLint, Stylelint with `stylelint-declaration-strict-value` (blocks raw colours and sizes outside the tokens), Prettier, Vitest, and Playwright with axe-core for browser and accessibility tests.
- Left out: Storybook (the app gets its own Design system page instead) and Turborepo (not needed yet).
- TypeScript stays on version 6 for now, because the linter's TypeScript support (typescript-eslint) doesn't work with TypeScript 7 yet. ESLint stays on version 9 for the same reason (Next.js's lint rules). Move up when they support the newer versions.

Why: CLAUDE.md asks for the owner's OK before any new library. Everything on the list is free and open source.
