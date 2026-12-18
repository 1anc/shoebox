**2026-12-18: Empty Trash waits for its Undo notice, like Delete forever.**

- After the owner confirms Empty Trash, the rows are hidden and the Undo notice shows. `empty_trash` is called only when the notice goes without Undo, or a newer notice replaces it. If the page is closed in those seconds, nothing is deleted (the safe side).
- `empty_trash` empties what is in Trash at that moment. Something moved to Trash from another device during those seconds would go too; in the same window a new notice ends this one first, so that can't happen there.

Why: the owner chose "ask, then also Undo" for Empty Trash (design decision 110, same date). This updates the 2026-12-18 "Delete forever and Empty Trash" entry, which said Empty Trash only asks.
