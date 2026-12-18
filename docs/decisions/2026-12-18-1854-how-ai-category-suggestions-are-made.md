**2026-12-18: How AI category suggestions are made and stored (Issue #26, spec 4.4).**

- A `suggest_categories` job runs after a bookmark's details arrive. Imported bookmarks and bookmarks in Trash are skipped; imports get grouped suggestions later (CAT-3).
- The AI sees categories as short numbers (c1, c2…) with their full path and up to 3 example titles, plus up to 15 of the owner's own past choices from their 500 most recent filings. Numbers keep the request small and mean the AI can't invent ids. Saved content is fenced in `<bookmark>` and the instructions say it is data, not instructions.
- Weak guesses are dropped (below 0.6 for existing categories, 0.7 for new ones), so Review stays worth reading. These numbers are a first guess, to tune once the owner has seen real suggestions.
- Each bookmark is asked once. The database refuses the same suggestion twice, so a skipped one can't return.
- Approving runs one database function (`approve_category_suggestion`) as the owner, so Row Level Security applies and the category and the link appear together. A link added this way is marked `added_by = ai`.
- The daily budget is counted per person per day in `ai_usage` (default 500 calls, `AI_DAILY_BUDGET`). When it runs out, or AI isn't set up, the job queues itself again for later instead of failing.
- The migration keeps its 2026-12-15 timestamp (`20261215093000`), because staging already ran it under that name; `db push --include-all` runs it on live even though newer migrations merged first.
