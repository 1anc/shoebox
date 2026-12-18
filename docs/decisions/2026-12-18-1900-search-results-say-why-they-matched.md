**2026-12-18: Search results say why they matched (spec 5.1).**
- The owner searched for a word and couldn't see why one result was there: the word was only in its description (an imported excerpt), which the app didn't show anywhere.
- A new database function, `search_snippets`, takes the ids on screen and the search words. For each bookmark whose title doesn't hold all the words, it returns the first field that does (note, then description, then link) and a short `ts_headline` snippet. It runs as the signed-in user, so it only sees their own rows.
- It's a second small query after the list, for the shown results only, rather than part of `search_bookmarks`: the list and its sorting stay unchanged, and if snippets fail the list still shows.
- The matched words are marked with two private-use characters (U+E000, U+E001) instead of HTML, so the page never has to trust markup from the database.
- The Details tab now shows the description under the meta line.
