**2026-12-21: The preview check keeps its big library between runs, and a database function whose speed depends on its argument is planned for that argument.**

Random preview-check failures (Issue #60) came from staging queries that sometimes took several seconds and a few that passed the database's 8-second limit for signed-in requests. Staging's own statistics showed two causes:

- The big-library check made about 8,650 bookmarks and 10,000 category links for the test account on every run and deleted them again, so the free staging database was busy deleting and cleaning up while the next checks ran. The big library now belongs to its own test account (`preview-check-big@shoebox.invalid`), is made only when it isn't all there, and stays. It uses ids of its own, so branches with the old check don't clash with it.
- `import_category_counts` was a plain SQL function, which Postgres plans once for "any import". With the owner's 8,650-row import in staging it read the whole `import_items` table every time (1,232 ms measured), so the import's count check sometimes failed and showed "0 now" for every category (Issue #117). As a PL/pgSQL function with `plan_cache_mode = force_custom_plan` it is planned for the import asked for: 2.8 ms, same answer. Use the same pattern for any new function whose best plan depends on which row it is asked about.

The count check screen also now says when the check couldn't run and offers Check again, instead of showing counts it didn't make (spec 8.0 rule 5).

Downside: staging keeps about 8,650 test bookmarks at all times, a few MB of its free 500 MB.
