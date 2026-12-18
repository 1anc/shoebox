**2026-12-18: "Last opened" sort (Issue #13, spec 5.3).**
- Sorts by `bookmarks.last_opened_at` (from open tracking, Issue #16), most recent first. Bookmarks never opened come after, newest saved first, so the sort never hides anything.
- A new migration replaces `filter_bookmarks` and lets a category remember `opened` as its sort. Like the other non-default sorts, it goes through the filter function; the plain lists are unchanged.
