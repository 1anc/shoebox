**2026-12-14: "+ New" and the first real library (Issue #5, NAV-1).**
- "+ New" writes the bookmark straight away as the signed-in person, then queues a `fetch_details` job. A link shows its address and "Getting details" until the job fills in the title.
- The URL module (`packages/core/src/url.ts`, architecture pattern 5) holds the list of tracking codes, the duplicate key and the link finder. The rule for what "+ New" text becomes lives in the `capture` module (`packages/core/src/capture.ts`), so the share sheet and the extension reuse it.
- Saving the same link twice opens the bookmark already saved instead of making a second one. The "Already saved" banner and the Save history come with the save sheet (Phase 2) and the extension.
- The `sampleLibrary` switch now only applies when a copy has no Supabase (the browser tests, and previews before setup). It is removed once the owner has tried saving on the preview.

Why: spec 1b and 2.1 ("+ New" follows the share sheet's rule), architecture patterns 1 and 5.
