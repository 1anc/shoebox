# Raindrop export samples

Made-up bookmarks in the exact format of a real Raindrop export (checked against the owner's own export on 2026-12-14). No real data. Used by the Raindrop import tests (Issue #23, spec 8.1).

- `raindrop-sample.csv`: 19 bookmarks. Columns: `id, title, note, excerpt, url, folder, tags, created, cover, highlights, favorite`.
- `raindrop-sample.html`: the same 19 bookmarks as Raindrop's HTML (Netscape bookmark file) export.

Neither format has any reading history (no "last opened"). The HTML's `LAST_MODIFIED` is the last edit time.

## Edge cases in the files

| Edge case | Row id | What the import must do |
| --- | --- | --- |
| Category path separator is `" / "` (space, slash, space) | 1000000003, 1000000004 | Split only on `" / "` |
| A category name contains `/` (`Apps / Notes/PKM alt`) | 1000000003 | Keep `Notes/PKM alt` as one name, 2 levels |
| 3-level category | 1000000004 | `Travel > Trips > Norway` |
| Two different collections both called `Self / Health` | 1000000014, 1000000015 | CSV can't tell them apart. HTML shows two folders. The owner decided (2026-12-14): merge them into one category |
| Parent categories with no bookmarks of their own (`Self`, `Travel / Trips`) | | Appear only as parents in the CSV path |
| `Unsorted` | 1000000001, 1000000006, 1000000018 | Open: spec 8.1 doesn't say. Likely Inbox (no category); confirm with the owner in Phase 3 |
| Automation tags `IFTTT`, `reddit <name>` (the tag IFTTT adds beside it), and date tags like `October 17 2023` | 1000000010, 1000000011 | The owner decided (2026-12-14): replace `IFTTT` + `reddit <name>` (the tag IFTTT adds beside it) with one tag, `via IFTTT`; drop date tags |
| Tags are separated by `", "` in the CSV and `","` in the HTML | 1000000002 | Split and trim |
| Reddit `/s/` share link | 1000000006 | Resolve to the real post later (background job) |
| Same Reddit post, different URL forms (`www` with `/_/` vs `old.` with a slug) | 1000000001, 1000000007 | Normalize to the same post |
| Exact duplicate URL in two categories | 1000000008, 1000000009 | Handled by the import's matching rules and the duplicate finder (spec 8.5) |
| Reddit comment permalink, and a subreddit link that isn't a post | 1000000017, 1000000019 | Not treated as a plain post |
| Hacker News discussion link | 1000000005 | Kept; comment capture is Issue #64 |
| Several highlights in one cell, joined by a blank line plus `Highlight:`, and one highlight that contains a blank line itself | 1000000013 | Split on `"\n\nHighlight:"`, not on blank lines. The HTML has one `<blockquote>` per highlight, with a colour |
| Multi-line note with quotes and commas | 1000000012 | Kept exactly |
| Quoted title with a comma; multi-line excerpt | 1000000002 | Standard CSV quoting |
| Tracking parameter in the URL (`utm_source`) | 1000000002 | Cleaned link (spec 2.3b), original kept |
| Oldest bookmark (2019) and `http://` link | 1000000018 | Saved date kept as is |
| `favorite` true | 1000000002, 1000000012 | Starred |
| `created` has milliseconds (`.824Z`); HTML dates are whole seconds | all | Use the CSV time |

## Real export, for scale (2026-12-14)

A real export has thousands of bookmarks and categories up to 3 levels; few have highlights or notes. Empty categories are not in either file (inferred).
