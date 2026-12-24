**2026-12-24: The category picker's guesses are scored in the database from the page's own words and its site, not by AI.** (Issue #137, spec 2.1)

`category_guesses()` compares one page with everything filed before. A first version only knew sites: for a site never saved before, it fell back to the last used and biggest categories, and the owner found those suggestions useless.

How often the right category was offered, replaying a year of real saves:

| | Guesses shown | All pages | Sites never saved before |
| --- | --- | --- | --- |
| The 6 biggest (before) | 6 | 20% | |
| Site, then last used, then biggest | 6 | 61% | 40% |
| Words, name and site (this) | about 2 | 62% | 45% |

- A word counts only as far as a category has it more often than the whole library does. Without that, the biggest categories were offered on almost every page.
- Weak guesses are left out: the first needs 1.5 points, each next one 2.5 and half of the best one's, and at most 4 show. A looser version offered the right category more often (70%) with 3 chips, but read one by one, about half of those chips had nothing to do with the page. The stricter one cut unrelated chips by about two thirds. The owner's complaint was about the unrelated ones.
- A category name counts only when all of it is on the page ("new" is not "New apartment"), and for half when only the description or note has it.
- No AI: it answers at once, costs nothing, and works before the AI's own suggestions arrive. Those keep their amber chips (spec 4.4).
- Asked per bookmark, when the Details tab or the save sheet opens, so the answer is there before the picker is. It takes about 0.1 to 0.2 s on a library of 9,000 bookmarks, and text is cut to size so a very wordy page can't make it take long.
- Asked with a plain request instead of a server action. Next.js sends server actions one at a time, so a slow guess held up the save after it.
- Leaving out German filler words as well as English ones made no difference in the replay, so only the English ones are left out.
- Downside: a page in words the library has never seen, or with only a brand name for a title, gets few guesses or none, and about a third of the guesses still don't fit, mostly on pages with long descriptions.
- `category_habits()`, from the first version, is not used by the web app. It stays for the phone's sheet and the Vivaldi popup, which need a small copy to guess offline (next part of Issue #137).
