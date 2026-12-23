**2026-12-23: The category picker guesses from a small summary of past choices, not from AI.** (Issue #137, spec 2.1)

`category_habits()` gives one small JSON object: the last used categories, the biggest ones, and the 3 most used per site or subreddit. `guessCategories` in `packages/core/src/organize.ts` mixes them for a link. Replaying a year of real saves, the right category was among 6 guesses about 3 times as often as with the 6 biggest.

- A summary for all sites, rather than asking the server about each page, so the picker never waits, the server is asked at most once a minute, and the phone and the Vivaldi extension can keep a copy and guess offline.
- Only the 1,000 sites used last are included. On a large library that is about 14 KB sent, and the replay was as good as with every site.
- An imported bookmark counts as used on the day it was first saved, so an import doesn't make old categories look recent.
- The place a link is from is worked out twice, in `linkPlace` (TypeScript) and `link_place` (SQL), because both sides need it. The same examples test both.
