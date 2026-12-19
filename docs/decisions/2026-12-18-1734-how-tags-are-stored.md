**2026-12-18: How tags are stored (Issue #11, spec 4.3).**
- Two tables in the `organize` module: `tags` (name, aliases, merged_into, deleted_at) and `bookmark_tags` (added_by, confidence, removed_at, merged_from). Kind (format, purpose, place) waits for AI tags in Phase 3.
- Taking a tag off a bookmark marks the link (`removed_at`) instead of deleting it. That is what lets AI tags follow TAG-1 later: the tagger must skip any bookmark and tag pair that has a link, removed or not.
- Merging moves the links to the target and marks them (`merged_from`), adds the old name to the target's aliases, and marks the old tag merged. A bookmark that already had the target keeps its own link. Undo (`unmerge_tags`) moves exactly those links back. Removed links move too, so a removed AI tag stays removed.
- Removing a tag from the whole library marks the tag (`deleted_at`); its links stay, so Undo brings it back on the same bookmarks.
- Tag names keep the capitals the owner types but are unique ignoring capitals, like categories. AI tags (Phase 3) are lowercase by their own rule.
- Tags live on the Details tab with "Add tag". Rename, Merge and Remove are in the tag's right-click menu (long-press on the phone). There is no tag page: the owner decided on 2026-12-19 that a filtered view is never its own screen, so tapping a tag will filter the library instead. Until the database's filter function (Issue #13) knows tags, which is the next pull request, tapping a tag does nothing.

Why: spec 4.3 (TAG-1, aliases for near-duplicates); the database does the checks so the AI tagger and the phone can't get them wrong.

