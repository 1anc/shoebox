**2026-12-14: The app's server code runs in Frankfurt (`fra1`), next to the database.** Vercel ran it in Washington (`iad1`, its default), while both Supabase projects are in Frankfurt. Every page load and every search then crossed the Atlantic several times (checking who is signed in, then the query), which made search feel slow (the owner, trying PR 76). `apps/web/vercel.json` now sets the region. The free Hobby plan allows one region of our choice.

Also, while the server searches, the list filters the bookmarks already on screen (`apps/web/app/library/quick-filter.ts`, plain "every word appears" matching). It is only a placeholder for the moment before the server answers, not a second search: search stays server-only (gap review D5), and the server's results always replace it.

Why: spec 5 asks for results in about 300 ms; architecture "Where things run".
