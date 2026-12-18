**2026-12-13: Design-phase decisions added to the spec and architecture (v1.1).**
- The app is called Shoebox.
- The UI is built on shadcn/ui (Radix underneath), themed only through one tokens file. The copied component files are never edited.
- Fonts: Hanken Grotesk and Literata. The accent colour is near-black, with no brand colour.
- Empty states use our own line drawings. Charts are hand-made, with no chart library.
- The clickable prototype in `design/prototype/` is the reference for screens. `docs/design-decisions.md` holds every UI decision.
- Navigation: five phone tabs (Library, Categories, Rediscover, Review, Insights), a desktop sidebar with pinned categories, and one "+ New" button.
- The bookmark page has four tabs: Page (the default), Reader, Saved copy and Details. The desktop panel can be closed.
- The save sheet says "Saved to library" and has a Done button.
- Insights get their own interactive screen.

Why: The owner made these choices in the design threads on 2026-12-13. The spec and architecture had not caught up.
