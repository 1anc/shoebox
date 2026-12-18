**2026-12-15: How categories are stored (Issue #9, spec 2.4 and 4.1).**
- Two tables, `categories` and `bookmark_categories`, in the `organize` module. The database itself refuses a 4th level, a category inside itself, a duplicate name among siblings, a link between one person's bookmark and another person's category, and any hard delete. The screens use the same rules from `packages/core/src/organize.ts` only to decide what to offer.
- Names are unique among siblings ignoring capitals and spaces at the ends, so "Food" and "food " can't sit side by side.
- The Inbox is computed, never stored: the `inbox_bookmarks` view lists live bookmarks with no live link to a live category.
- Moving a category to Trash keeps its bookmark links. Its bookmarks with no other live category show in the Inbox, and leave it again on restore. Everything trashed in one go shares one time, so a restore brings back exactly that group, and not a subcategory that was trashed on its own earlier.
- Restoring a category whose parent is still in Trash puts it at the top level, rather than refusing.
- Taking a bookmark out of a category marks the link (`deleted_at`); putting it back reuses the same row, so `added_by` history stays in one place.

Why: spec 4.1 asks for restore with links and the Inbox rule in 2.4; doing the checks in the database means the phone, the extension and the import can't get them wrong.
