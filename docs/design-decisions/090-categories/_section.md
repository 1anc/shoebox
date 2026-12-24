## Categories

- 2026-12-14: An open category is a "place", not a chip (the owner chose this after comparing previews). The category's name is the page title, with a Back arrow, and it is not repeated as a filter chip under the search box. Other filters inside it (such as Favorites) still show as chips, and Clear all keeps the category. Its ⋯ holds Select many and the category's own actions. Rejected: title "Library" with the category only as a chip; showing both.
- 2026-12-14: Phone: opening a category from the Categories tab stays inside the Categories tab (it stays highlighted), and Back returns to the tree (the owner chose this, option A). Categories = browse by where things live; Library = everything, search and filters. Rejected: dropping the Categories tab for a "Categories" button on Library (option B).

- 2026-12-13: Sidebar: pinned categories first, above a divider, then the full collapsible tree straight away. The tree remembers which branches are open.
- 2026-12-13: A search icon next to the sidebar's Categories heading opens a "Find a category" box.
- 2026-12-15: A "Collapse all" button (two chevrons pointing together) sits next to the sidebar's Categories heading, beside the search icon. It closes every open branch and only shows while at least one branch is open (the owner asked).
- Partly replaced (2026-12-21): only the list fades, not the top of the screen, see General look and feel. 2026-12-15: Clicking a place in the sidebar marks it straight away and fades the list until the new list arrives, so a slow answer never looks like a missed click (the owner found switching categories slow).
- 2026-12-15: The sidebar stays on screen while moving between the Library, the Inbox and categories; only the list next to it reloads (the owner chose this to make switching faster).
- 2026-12-13: The sidebar heading reads "118 Categories" (count before the word) and opens the All categories page. No separate expand icon, and no "All categories" link under the tree.
- 2026-12-13: The All categories page (also the phone's Categories tab) has search, sort (A–Z, Most used, Recent), a "Show empty" switch, Pinned, and the tree.
- 2026-12-13: The sidebar and the Categories page keep separate open/closed state. Sort only affects the page, and the sidebar is always A–Z. Changes to the categories themselves (pin, rename, move, icon) show in both.
- 2026-12-13: The pin icon sits before the count, and only on pinned rows. Unpinned rows show no faint "ghost" pin, and there's no pin on hover. Pin and unpin through the right-click menu.
- 2026-12-13: Manage a category through a right-click menu, and a ⋯ button on an open category (for phone): Pin, Change icon, Rename, Move to… (searchable, hides places deeper than 3 levels), Move to Trash.
- 2026-12-13: Moving a category to Trash asks first, takes its subcategories with it, and shows an undo toast. Bookmarks left with no other category go back to Inbox.
- 2026-12-15: No dragging to reorder categories for now; they are always A to Z (the owner decided).
- 2026-12-15: The Undo notice is a dark bar at the bottom centre with the text and an Undo button. It disappears after 15 seconds, and waits while the pointer or keyboard focus is on it (the owner found 8 seconds too quick). Built without a toast library.
- 2026-12-15: Move to and Rename also show the Undo notice ("Moved “Bread” into “Homelab”", "Renamed to “Baking”"); Undo puts it back (the owner chose this over a notice for Trash only).
- Replaced (2026-12-15): see below. 2026-12-13: Category icons come from Lucide icons plus emoji. The picker is searchable and browsable by group. AI suggests icons and the owner approves them.
- 2026-12-15: Category icons are **Lucide icons only, no emoji** (the owner: they don't like how emoji look in the interface). The picker is searchable, browsable by group, with a Recent row; the selected icon is filled with the accent green. AI suggestions (Phase 3) stay.
- 2026-12-15: Creating a category stays one tap. Then a "Created 'X'" line offers an optional **Choose icon** button that opens the icon grid with Skip and Use this icon (the owner chose option A; rejected: an icon required before creating, option C).
- 2026-12-15: The Categories page (built): title, a "Find a category" box, then the sort (A–Z, Most used, Recent) and the Show empty switch on one line, Pinned, a line, and the tree. Rows are full list height with the icon, name, a pin (only when pinned) and the count. Search lists matches with their grey path, as in the sidebar. Collapse all sits in the top bar while a branch is open. The pin before the count now also shows in the sidebar.
- Open: The owner may prefer a dropdown for the sort control on the Categories page.
