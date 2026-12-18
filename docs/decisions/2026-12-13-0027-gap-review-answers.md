**2026-12-13: Gap review answers (spec and architecture v1.2).**
1. Bulky text (page text, Reddit comment trees, text read from files) lives as files in R2. The database keeps titles, notes and search data. Why: the free database holds 500 MB.
2. Imported snapshots come from Raindrop's copies first (plain downloads). Fresh snapshots run in batches that the owner starts from Settings › Background work › Snapshots. New saves are snapshotted every few hours. Why: a private repo gets about 2,000 GitHub minutes a month, and the owner wants control over big runs.
3. Supabase Cron wakes the job worker every minute. Why: Vercel's free plan runs scheduled jobs once a day.
4. Reminders and the morning item are scheduled on the phone. Server push is logged for later (Issue #47). Why: no new service for now. The owner accepted that server alerts show only in the app and desktop-set reminders can lag by up to 15 minutes.
5. Search aims for about 300 ms and runs on the server only. Offline, the phone matches titles and categories. This replaces the 100 ms target and the local search index. Why: one search path is much simpler, and the owner is fine with a little more time.
6. Phase 0 measures the share sheet's cold start. If it's over 1 second, the save sheet becomes a small native Android screen.
7. Offline conflicts: the latest change wins per field. For notes, both versions are kept and the owner picks one.
8. Imported bookmarks get grouped category suggestions in Review, not one per bookmark.
9. Files in R2 keep one copy for now. The full export includes them.
10. The logo gets a short design thread.
11. Shared "title + link" text uses the title as the title, not as the note.
12. Photos and files can be saved from Phase 2, and AI reads their text from Phase 3. Saving several shared links separately is for later (Issue #48).

Why: The owner's answers to the gap review on 2026-12-13.
