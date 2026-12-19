**2026-12-18: Delete forever and Empty Trash (Issue #11, spec 4.5).**

- The database lets a person remove a bookmark or category for good only once it is in Trash (delete policies with `deleted_at is not null`), so no code path can hard-delete a live item (CLAUDE.md product rule 3). `delete_category_forever` removes a trashed category with the subcategories under it, deepest first; `empty_trash` removes everything in the caller's Trash. Both run as the caller, so Row Level Security applies.
- Delete forever is undoable by waiting: the row disappears and the Undo notice shows, and the delete is sent only when the notice goes without Undo (or a newer notice replaces it). If the page is closed during those 15 seconds, the item simply stays in Trash, which is the safe side. Empty Trash is the one action that asks first (spec 1).
- A category trashed together with its subcategories (same time) is one row in Trash. A subcategory trashed on its own earlier is its own row.

Why: spec 4.5 and design-decisions "Trash and first run".
