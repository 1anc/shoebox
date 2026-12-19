**2026-12-19: Every action shows its result at once and the server confirms in the background; a failure undoes the change with a plain-English message.**

Why: the owner found that adding a tag did nothing for about a second, which felt like a bug, and asked for one way to fix this across the whole app rather than screen by screen. Each server action takes a round trip to the database and then reloads the screen's data (`revalidatePath`), which the owner felt as about a second. Spec section 1 already asked for visible feedback within 100 ms.

How: one shared helper, `useInstant` in `apps/web/app/library/instant.tsx` (architecture pattern 14), built on React's own `useOptimistic`, so no new library. It is shared like the Undo notice. The star, Archive, Move to Trash and their Undo use it first; the other actions move onto it one area at a time, in small pull requests.

Delete forever and Empty Trash already change the screen at once; the server deletes only once their Undo notice has gone, because a deletion can't be taken back. Exceptions that still wait for the server, with a "working…" state: signing in, connecting the phone or extension, imports, and results only the server can work out (AI suggestions, search results, Reader text).

Downsides accepted: for about a second the screen can show a change the server later refuses; the screen then goes back and says so. Closing the page within that moment might lose the change if the request has not reached the server yet.

Tests: browser tests slow the test server down and make it refuse (`e2e/instant-actions.spec.ts`).
