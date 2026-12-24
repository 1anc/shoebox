**2026-12-24: The phone's sheet and the Vivaldi popup guess categories in two steps: from a small copy at once, then from Shoebox.** (Issue #137, spec 2.1 and 2.2)

The sheet is open for a few seconds, often before the save has reached Shoebox, and saving never waits (product rule 1). So the device can't rely on `category_guesses()` alone, as the web app does.

- **At once, even offline:** each device keeps a small copy (`category_habits()`): how strongly each site or subreddit belongs to which categories, and the words of each category's name. It gives the same points as the database does. It holds the 2,000 sites used most, about 145 KB on a library of 9,000 bookmarks. It never holds titles or links.
- **Then Shoebox:** once the save has its bookmark, the device asks what fits, and asks again until the page has been read (`settled`), or until it has tried a few times.
- **Nothing moves:** the first guesses keep their places. Later ones join after them, and only while they fit in the two rows kept free from the start. Downside: a good guess with a long name can be left out. Browse all and the search still find it.

How often the right category was offered, replaying a year of real saves:

| | All pages | Sites never saved before |
| --- | --- | --- |
| The 6 biggest (before) | 20% | |
| Device only (offline) | 42% | 13% |
| Device, then Shoebox | 62% | 45% |

- About a third of the chips shown are the category that was picked; the 6 biggest offered 6 chips to be right a fifth of the time.
- Downside: offline, a site never saved before gets a guess only when a category's name is in its title.
- AI's amber chips stay in the web app for now (spec 4.4).
