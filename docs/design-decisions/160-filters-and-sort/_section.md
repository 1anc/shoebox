## Filters and sort

These follow the prototype's Filters sheet and Sort menu. Claude chose the details below while building Issue #13 (2026-12-15); the owner hasn't tried them yet, so each is open to change after the preview.

- 2026-12-15 (Claude, from the prototype): The row under the search box starts with a quiet "Filters" chip that shows how many filters are on, then one dark chip per filter with a × (tap to remove), then "Clear all". With no filter on, it shows one-tap chips instead: Reddit, Has notes, Needs details. Favorites and Reminders join them when those features exist.
- 2026-12-15 (Claude, from the prototype): The Filters panel is a bottom sheet on the phone and a panel on the right on desktop, as wide as the bookmark panel. Sections from top to bottom: Show only (switches: Has notes, Needs details, Archived), Content type, Saved, Sites and subreddits, Categories. Every option shows its count in grey; a choice applies to the list at once, and the bottom button reads "Show 16 bookmarks". Clear all sits next to it.
- 2026-12-15 (Claude): Sites show the 12 biggest, plus a "Search sites" box for the rest. Categories show the full tree with a "Find a category" box; inside an open category, only its subcategories; in the Inbox, no Categories section.
- 2026-12-15 (Claude): "Pick dates" opens two date boxes (From, To) using the phone's or browser's own date picker, and "Use these dates". No calendar library was added (it would need the owner's OK). The chip reads like "1 Jan – 31 Mar 2024".
- 2026-12-15 (Claude, from the prototype): Sort sits on the right of the "16 bookmarks" line, as a small button with the current sort ("Newest"). Its menu lists Newest, Oldest, Title and Random; with Random on, that item reads "Shuffle again". While searching, the button is hidden and the line says "best match first".
- 2026-12-15 (Claude): When filters leave nothing, the list says "No bookmarks match these filters" with a "Clear all filters" button.
- 2026-12-18 (the owner): Favorites is a quick filter: a "Favorites" chip with a star comes first among the one-tap chips, and a Favorites switch sits at the top of "Show only" in the Filters panel. Inside the Favorites place both are left out.
- 2026-12-18 (the owner): the filter chips sat too close to the search box; there is now a gap of about 10px (the space-3 token) between them.
- 2026-12-18 (Claude): the Sort menu lists Newest, Oldest, Last opened, Title, Random, in the spec's order.
- 2026-12-18 (the owner): the sort button stays while searching. Best match is the default for each search, and the other sorts can be picked too. The count line keeps the number of results ("12 bookmarks for “rye”"); ", best match first" is added only while on Best match.
