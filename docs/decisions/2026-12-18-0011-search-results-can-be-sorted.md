**2026-12-18: Search results can be sorted (Issue #13, spec 5.3).**
- The owner asked to keep sorting while searching (it used to disappear). The sort menu gains "Best match" while searching, picked by default for each new search. `filter_bookmarks` now uses the search's order only when the sort is `best` (a new migration); any other sort re-orders the matches.
- A sort picked during a search isn't remembered for the place, so the Library or a category keeps its own sort after the search.
