**2026-12-14: The first background job: fetching details (Issue #5, spec 2.3).**
- Each job type is listed once in `packages/core/src/jobs.ts`, with its runner and retry timings (1 minute, 10 minutes, 1 hour, then daily for 7 days; "needs details" after the quick retries).
- Right after a save, the app runs the worker in the same server call, after the answer has gone back to the browser (Next.js `after`), so saving never waits. Retries run whenever the worker next runs. The every-minute Supabase Cron call that also picks up retries is its own follow-up Issue.
- The worker uses the admin key only to claim jobs; everything else goes through `asOwner` (`packages/db`), which adds the owner to every read and change and can't move a row to another owner.
- Details are read from the page's `<head>` with a small built-in reader (OpenGraph, meta tags, `<title>`), with no new library. Readable page text (Reader, `page_content`) comes with its own feature.
- The fetcher refuses private and local network addresses, also after each redirect, and stops after 20 seconds (architecture pattern 11).
- YouTube and Vimeo are asked through oEmbed, their official "describe this link" address, because their pages don't give simple readers a title (Issue #70).
- While a bookmark says "Getting details", the library reloads itself every 3 seconds for up to 90 seconds, so the title appears without a manual refresh.
- Saving a link that is already saved adds any new note text below the old note and says "Already in your library" in the "+ New" box, with an "Open it" button (Issue #73, spec 2.1). The full "Already saved" banner and Save history come with the save sheet.

Why: architecture patterns 1, 10 and 11, and product rule 1 (saving never waits).
