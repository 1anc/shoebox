**2026-12-13: Imports follow 10 safety rules: dry run, staging first, backup, no silent drops (counts must add up), count checks, spot checks, originals kept, undo per import, resumable, tested on real data. A new import_items table brings the data model to 24 tables.**

Why: The owner wants the import to be especially robust. It moves 9,000+ bookmarks they can't afford to lose.
