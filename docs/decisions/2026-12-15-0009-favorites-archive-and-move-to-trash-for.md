**2026-12-15: Favorites, Archive and Move to Trash for bookmarks (Issue #11, spec 4.5).**
- A star is a column on the bookmark (`is_favorite`), not a category or tag, so starring never touches where a bookmark lives. Archive keeps `status = 'archived'` and Trash keeps `deleted_at`, both from the first migration. Archiving or trashing keeps every category link, tag and note, so Undo and Restore bring the bookmark back exactly as it was.
- Favorites and Archive are places with their own address (`/favorites`, `/archive`), like the Inbox, listed under Quick filters in the sidebar with counts (spec 1b). Searching inside Archive searches archived bookmarks only; the Library's search leaves them out (spec 4.5). The Filters panel (Issue #13) adds the same options as filters separately.
- One Undo notice for the whole frame (`apps/web/app/library/undo.tsx`), shared by category and bookmark changes, so two notices never sit on top of each other. A failed change shows its plain-English reason in the same place, without Undo.
- In the browser tests, changes to the made-up bookmarks are kept in the test server's memory, separately for each test (a `shoebox-test` cookie), because tests run side by side.

Why: spec 4.5 and rule 3 of CLAUDE.md (nothing is removed without the owner's action).
