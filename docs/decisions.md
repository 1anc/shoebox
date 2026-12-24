<!-- Made by scripts/decision-log.mjs from docs/decisions/. Don't edit this page: add a file to docs/decisions/ instead (see docs/decisions/README.md). -->

# Decision log

Why things are the way they are. Each decision is its own small file in `docs/decisions/`, so two pull requests never edit the same lines. `docs/decisions.md` joins them all into one page, newest first. That page is made by `scripts/decision-log.mjs` every night (and on demand from the Actions tab), so never edit it by hand.

How to add a decision:

- Add a new file named `YYYY-MM-DD-HHMM-short-name.md`, using today's date and the current time in UTC, for example `2026-12-18-1730-search-ranking-switch.md`. The time only keeps decisions from the same day in order.
- Start it with `**YYYY-MM-DD: The decision in one sentence.**`, the same date as the file name, then say why. Add the Issue and spec section where there is one.
- Old entries are never edited. If a decision changes, add a new file that says which older one it replaces.
- `node scripts/decision-log.mjs --check` checks the names; CI runs it too.

Entries from before 2026-12-18 were moved here from the old single file. Their times (00:01, 00:02 and so on) are placeholders that keep their original order.

---

**2026-12-24: Each preview check makes its own temporary database, instead of waiting for the shared staging one.**

The owner chose this from four options (Issue #158). Every run used to sign in as the same test user in staging, so only one could run at a time. A run takes about 6 minutes; on 2026-12-23 between 19:00 and 21:00 UTC the typical run waited 8.5 minutes first, and the longest wait that week was 18.5 minutes. Staging also pauses for several seconds now and then (Issue #60), which failed some runs for no fault of the change.

Now a run starts Supabase's own local version (database, sign-in and data address, `supabase start`) on its GitHub machine, with the branch's migrations, and throws it away afterwards. It costs nothing on a public repository, uses no Vercel time, and gets no key to the staging database. A staging run and a run of only some checks show under their own names on the pull request, so their pass can't cover a failed full run. Files still go to the staging bucket, under new owner ids that are emptied when the run ends.

Not chosen: only running related steps (a good habit, but the line stays), several test users in staging (the job worker takes any user's jobs, so runs would take each other's), and only making the checks faster.

Downsides:

- It doesn't show problems that only happen on Supabase's own servers: their settings, limits, pauses and distance. So a change to the database, sign-in, file storage, or how lists, search or filters are read gets its last full run with `database` set to `staging`, which still goes one at a time. Applying new migrations to staging on every pull request (`database.yml`) is unchanged.
- The branch is tested with its own migrations only, not with those of other open pull requests. Staging has them all.
- The database is close and fast, so a mistake that only shows when the server is slow is less likely to turn up by chance. The big-library speed check keeps its 1.5 s limit, but its queries take about half as long there as on staging, so a slowdown can hide. The slowed-down tests in `apps/web/e2e` cover that on purpose.

---

**2026-12-24: A pull request that changes only text skips the browser tests.** The owner agreed, because a text-only pull request (#150) waited about 7 minutes for its checks, and nearly 6 of those were browser tests that text can't affect. Text means `.md` files in `docs/` and the main `CLAUDE.md`. Any other file, or any doubt about what changed, runs everything. Every other check still runs, and so does everything on main.

The step is skipped inside the `check` job instead of with a workflow path filter, so `check` still reports a result and "all checks passed" still arrives. The comparison is our own small script (`scripts/text-only.mjs`), not a ready-made GitHub action, so no outside code is added. Issue #157.

---

**2026-12-24: An emulator test checks that an installed app is offered the next build, against a stand-in for GitHub.**

Why: build 24 was never offered build 29 (Issue #140), and no check noticed, because the checks only looked at the release and never at a phone. Now every pull request that touches the Android app installs it on an emulator and opens it, with a newer build waiting (Issue #149).

- The test never touches the real releases. A separate build type (`updateCheck`) looks for updates on the machine running the emulator. The apps we hand out can't be pointed elsewhere: their address is fixed when they are built, and the workflow checks that both addresses are GitHub's.
- It runs in its own job, without the signing key and with read-only access to the repository. The app under test is signed with a throwaway key.
- The phone's clock is moved forward instead of waiting out the app's 5-minute retry.
- A failure shows on the pull request. It doesn't stop a build started by hand from `main`, because waiting for it would add about 7 minutes to every build.
- Not covered: the live app while signed in (the test uses the test app, signed out), downloading and installing the update, and an app that is only ever used from the share sheet. Only the app's main screen looks for updates today (Issue #143), so the test checks that sharing first doesn't get in the way of the offer.

---

**2026-12-24: Every thread follows the same steps from request to hand-over, and what our checks miss is kept in a short lessons list.** The owner kept finding basic problems that passing tests hadn't caught: quick filters vanished once one was picked, a bar covered part of the list, and category suggestions didn't fit new sites. Some screens were also built first and corrected afterwards. The owner agreed to these rules, now in CLAUDE.md:

- One change per thread, so nothing gets buried in a long one. Downside: more threads to look through.
- Agree what "done" means before building, with a clickable mock-up and a short list. Downside: more for the owner to look at first, and building starts later.
- Use the change the way the owner would, read real results one by one, and have reviewers who didn't build it check it. Downside: each change takes longer.
- After a miss, find the gap and add a test. What a test cannot fully cover yet becomes a lesson.

Lessons are one file each in `docs/lessons/`, like the decision files, so pull requests don't clash. There is no joined-up page to rebuild, because the list stays short. A lesson is deleted once a test covers it.

---

**2026-12-24: A Reddit bookmark that is still waiting for its details takes them from its captured post (the comments the phone or Vivaldi read), in the enrich module, whichever of the two finishes first.**

Why: Reddit refuses its share links (`/r/<sub>/s/<code>`) to Shoebox's server (live log: 403). A share link from a Reddit app therefore stayed "Needs details" with its share address as the title, even though the phone had read the post a minute later. The capture already holds the post's real title, subreddit and id in `reddit_posts`, so `fillFromCapturedPost` uses them. It runs when a capture is kept, and in the details job when Reddit refuses it, so the order doesn't matter. The details job never turns a "done" bookmark back into "needs details".

A first version sent the page's `<head>` from the phone and reused Vivaldi's auto-fill route. QA, the tech lead and security reviewed it before hand-over, and it was dropped for three reasons:
- It failed when the phone finished before the server's own try.
- It sent up to 200 kB per capture over mobile data.
- It trusted a page address that wasn't checked against the captured post.

A second review tightened it:
- A share link takes the post's key only if the capture has a well-formed post id and the same subreddit the share link names. The device's word is otherwise trusted on purpose, because it writes only to its owner's own bookmark.
- The subreddit becomes the site name only in the form `r/<name>` or `u/<name>`. The title is cleaned to one line of at most 300 characters.
- A stand-in title is replaced: none, the address itself, Reddit's general title, or words made from the address. A title the owner typed is kept.
- The update applies only if the title and state are unchanged since they were read.
- A share link with no title waits for the capture before AI suggestions are asked for, since those are asked only once per bookmark.
- The worker's final "needs details" never undoes a "done".

---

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

---

**2026-12-24: The phone's "Update available" check reads a small `latest.txt` file through GitHub's plain download address instead of GitHub's API.**

Why: the owner's phone (build 24) was never offered build 29, hours after it was published, while the release itself was correct. GitHub's API lets a caller that isn't signed in make only 60 requests an hour per internet address. Phone carriers and hotel networks put many people behind one address, so the limit can be used up by others, and the app then silently waits another hour. This is a likely cause, but it couldn't be confirmed from the phone. The download address (`github.com/<repo>/releases/download/<tag>/<file>`) has no such hourly limit. The Android workflow now uploads `latest.txt` (the release notes line, then the APK's name) next to the APK on `android-<app>-latest`. The app still asks the API if that file is missing, so a release made before this change still works. A fixed-name APK was considered, but the app needs the build number before downloading 1.5 MB.

Reviewed before hand-over by QA, the tech lead and security. Their points that changed the code:
- A check that hears nothing (no signal, a wifi login page, GitHub busy) used to cost a whole hour. It now retries after 5 minutes, which may matter as much as the API limit.
- Each check logs only its outcome (an HTTP status, or the API calls left), so a missed update can be explained next time.
- `latest.txt` is trusted only in the exact shape the workflow writes. A file in any other shape, or one over 4 kB, makes the app ask the API instead.
- The workflow reads the file back from the download address and fails if the app couldn't read it.

The build-number check isn't what stops a downgrade or a foreign file. Android's installer refuses an older version code, or an APK not signed with the app's key, whatever `latest.txt` says.

---

**2026-12-23: On GitHub's machine, the preview check waits up to 15 seconds for the server, and each check first lets the previous check's background jobs finish.**

Since the preview check moved off Vercel (2026-12-21), the app under test runs on a GitHub machine in the US, while the staging database is in Frankfurt. Every database call crosses the Atlantic, so server answers take about 2.5 times as long as on Vercel, which sits next to the database. For example, Archive's server answer went from about 1 s to about 2.6 s, and a page load sometimes took more than 5 s. Many checks waited Playwright's default 5 s for the server and failed at random (PRs 119, 125 and 133 on 2026-12-23). The waits for the server are now 15 s there, and still 5 s on Vercel. The checks that something shows at once measure that on their own (under 500 ms), so they are as strict as before.

The app also runs every background job in that one server. A job one check started (details, icons, AI tags) could still be running when the next check cleared the test account. The clearing then waited on its rows and timed out (Issue #136), and the job wrote into the next check's fresh data. Clearing now removes the jobs nobody has started, waits up to 60 s for the started ones, and tries a timed-out delete once more.

The live app is not affected: on Vercel it runs next to the database.

---

**2026-12-21: The preview check runs the app on GitHub's machine, not on Vercel.**

Vercel's free plan allows 4 hours of Active CPU per 30 days, and warned at 75% a week after the app went up. Going over it pauses every project, the live app included, and Vercel doesn't switch a paused free team back on by itself ([Vercel's docs](https://vercel.com/docs/functions/usage-and-pricing)). The preview check browsed Vercel previews with a real browser, 49 times on 2026-12-21 alone. GitHub's machines are free for a public repository.

So the workflow now builds the branch, starts it on the machine that runs the browser and uses the same staging database. A Vercel preview address can still be given, for changes to the job clock, the real AI or Vercel itself.

Downsides:

- Problems that only happen on Vercel (its time limits, its network, its region) are not caught by the default run.
- The job clock check is skipped without an address, because Supabase can only call a public one. The default run also points staging's clock at nowhere, so an old preview is no longer woken to do its jobs. Retries on staging therefore don't run by themselves between checks.
- The AI steps use the stand-in, because only Vercel has the AI key.

---

**2026-12-21: The phone app asks Android once for permission to show notifications, and the Reddit reader restarts if Reddit reloads its page.**

Android 13 and later hide an app's notifications until the person allows them, so the "Saving comments…" notification (spec 3) never showed on the owner's phone (bug #127). The app now asks once, when it opens. If the owner says no, comments are still saved, just without the notification, and the app doesn't ask again (Android also stops showing the question after two refusals).

The same day, one of two shared posts timed out with no comments. The reader is put into Reddit's page, and a reload of that page throws it away. The app now notices a page with no reader and starts it again, up to 4 times. A timeout is tried again later instead of being reported at once.

---

**2026-12-21: The preview check keeps its big library between runs, and a database function whose speed depends on its argument is planned for that argument.**

Random preview-check failures (Issue #60) came from staging queries that sometimes took several seconds and a few that passed the database's 8-second limit for signed-in requests. Staging's own statistics showed two causes:

- The big-library check made about 8,650 bookmarks and 10,000 category links for the test account on every run and deleted them again, so the free staging database was busy deleting and cleaning up while the next checks ran. The big library now belongs to its own test account (`preview-check-big@shoebox.invalid`), is made only when it isn't all there, and stays. It uses ids of its own, so branches with the old check don't clash with it.
- `import_category_counts` was a plain SQL function, which Postgres plans once for "any import". With the owner's 8,650-row import in staging it read the whole `import_items` table every time (1,232 ms measured), so the import's count check sometimes failed and showed "0 now" for every category (Issue #117). As a PL/pgSQL function with `plan_cache_mode = force_custom_plan` it is planned for the import asked for: 2.8 ms, same answer. Use the same pattern for any new function whose best plan depends on which row it is asked about.

The count check screen also now says when the check couldn't run and offers Check again, instead of showing counts it didn't make (spec 8.0 rule 5).

Downside: staging keeps about 8,650 test bookmarks at all times, a few MB of its free 500 MB.

---

**2026-12-21: How AI tags are added (spec 4.3, Issue #26 part 5).**

- The `suggest_categories` job queues a `suggest_tags` job when it is done, so a save's tags arrive within seconds (the save runs its own jobs first). Tags come after categories on purpose: the first real test tagged a Sourdough page "baking" at the same moment the AI proposed a new "Baking" category, so a pending new-category suggestion now counts as a category name. While the category job is only waiting for the AI (rate limit, budget), the tags wait too; if it fails for good, that bookmark gets no AI tags. It is a separate AI call from category suggestions: each task stays small and can be tuned on its own. The cost is one more call per save, well inside the free daily allowance at the owner's saving rate. The bulk import will need batching before it is tagged.
- The AI sees the owner's live tags (most used first, up to 300, counted over the 1,000 newest links), the category names and the bookmark's details. It answers names, not ids; Shoebox matches them to existing tags itself.
- Every rule is enforced in code after the answer, whatever the model says: lowercase, 1 to 3 words, no category names, at most 4 (TAG-2), never a tag on the bookmark or taken off it (TAG-1). Existing tags need confidence 0.6, new ones 0.75, so a vague new tag is dropped. These numbers are a first guess, to tune once the owner has seen real tags.
- Near-duplicates ("recipes", "to try") are matched to the existing tag by a simple rule (plural endings, and spaces or hyphens between words). The AI's other spelling is kept as an alias, so typing it later finds the same tag. Merging the owner's own near-duplicates is left to the monthly tidy-up (Phase 6).
- A bookmark is tagged once: any AI tag, kept or removed, means it is skipped. This is the simplest way to make sure re-processing never brings a removed tag back or adds a fifth.
- AI tags go straight into `bookmark_tags` (`added_by = ai`, `confidence`, and the new `model` column), not into `ai_suggestions`, because they apply without asking. Imported bookmarks are skipped until the owner reviews a 100-bookmark trial.

---

**2026-12-21: Preview test runs use a stand-in AI, and previews get their own Gemini key.**

Live and every preview shared one Gemini key, and Google counts the free daily allowance per Google project. In one hour the preview checks of three branches made 196 Gemini calls (148 icon suggestions for the sample Raindrop import's categories, the rest category suggestions for saved test links) and none came from live, yet live's suggestions stopped until the allowance reset. The app's own budget (`AI_DAILY_BUDGET`) is per owner, so it never capped the total.

The owner chose both fixes:

- The preview check's test account is marked `app_metadata.ai = "stand-in"`. On previews its AI jobs get each task's fixed stand-in answer instead of calling Gemini. Live ignores the mark. Only the admin key can set it. One step in `saving.check.ts` switches the mark off and checks that real suggestions still arrive.
- Previews get a second free key from a separate Google project (`GEMINI_API_KEY` for Vercel's Preview environment only), so nothing on previews can use up live's allowance.

Downside: imports and most saves in test runs no longer exercise the real AI. The one real step keeps the AI path itself covered.

---

**2026-12-21: Auto-fill sends the open tab's page to Shoebox, which reads it with the same code as the fetch_details job.**

When a "needs details" bookmark is opened in Vivaldi (spec 2.2, DET-1), the extension sends the page as the browser shows it (its HTML, at most 2 million characters) to `POST /api/extension/details`. The server runs `fetchDetailsJob` with a fetcher that returns that page instead of fetching it. So a bookmark fixed in Vivaldi gets exactly the same title, description, site and type as one fixed by a retry, and Reddit links keep their own rules. There is no second details reader in the extension.

- The extension only sends pages on its own copy of the "needs details" list (from `/api/extension/links`), and each one at most once while the browser runs. The server also refuses any page that isn't a bookmark marked "needs details". Pages the owner merely visits are never sent.
- The switch is the "all sites" access itself (`chrome.permissions`), not a separate setting, so it can't be on without the access, or the other way round. Turning it off gives the access back.
- The list is fetched again every 30 minutes, so a bookmark marked "needs details" a moment ago is filled in at the next open after that.

---

**2026-12-21: The preview check posts its result on the pull request as a "Preview check" check run.**

The preview check is started by hand (workflow_dispatch), and GitHub does not show hand-started runs in a pull request's checks list. So nobody watching the pull request, the owner or a Claude thread, saw when it finished; threads had to keep looking at the Actions tab. Now the workflow creates a "Preview check" check run on the branch's latest commit: "waiting" as soon as it is started, "running" when its turn comes, then passed, failed or cancelled (cancelled means another run took its place in the one-run queue, so start it again).

A check run was chosen over a commit status because tools that watch a pull request's checks (including the Claude threads) are woken by check runs finishing, but not reliably by commit statuses. The workflow's own token can write check runs with one extra permission (`checks: write`), so no app or new service is needed. It is not a required check: main has no required checks. Branches only report once they include this change (merge main into them).

The owner also chose (2026-12-21) to let waiting checks line up instead of cancelling each other: the test job's concurrency uses `queue: max`, so up to 100 runs wait their turn. Before, GitHub kept only one waiting run, and starting a third silently cancelled it. Downside accepted: a long line means longer waits, and a run for an outdated commit still runs unless someone cancels it by hand.

---

**2026-12-21: A saved Reddit post's pictures are downloaded by the device that read the post (the Vivaldi extension now, the phone later) and sent to Shoebox one at a time, which keeps them in R2 with a `media_files` row.**

Reddit often refuses servers (Phase 0: GitHub runners got 403 from Reddit), while the owner's browser already shows the pictures. Each picture is a separate request because Vercel takes at most 4.5 MB per request, so pictures over 4 MB are skipped. The server never trusts the sender: it only takes Reddit's own picture hosts (i.redd.it, preview.redd.it, external-preview.redd.it), checks the file's first bytes for JPEG, PNG, GIF or WebP (no SVG), and only for a bookmark whose Reddit post it already kept. A picture is recognised by its address without the query, because Reddit signs preview links afresh each visit. The phone will reuse `storeRedditImage` (packages/core/src/enrich/reddit-images.ts) through its own route.

---

**2026-12-21: The phone reads a Reddit post's comments for up to 3 minutes, with the extension's opening code.**

The Vivaldi extension stops after 1 minute because it works in the tab the owner is reading (the owner chose to keep that limit, Dec 20). The phone's reader is a background job in a hidden browser that nobody watches, with a "Saving comments…" notification, so it can wait for Reddit's pace instead: up to 3 minutes or the 1,000-comment cap. The page-opening loop (pace, retry once, stop on "rate limited") moved to `@shoebox/core/enrich/reddit-open`, so both readers stay the same. The phone polls the page for the result rather than giving Reddit's page a JavaScript bridge into the app. A share link is opened as it is (Reddit redirects to the post), so the server accepts a capture for a bookmark that is still a share link.

---

**2026-12-21: The extension keeps its own copy of the categories for the popup's picker, and the popup's ticks are only ever added to a bookmark.**

The popup must never wait for Shoebox (product rule 1), so the picker shows the copy kept in the extension and fetches a fresh one in the background each time the popup opens (as the phone's save sheet does). Ticks travel like the note: kept with the save, added on Done or when the popup closes, and sent with a save that waited for a connection. The web side reuses the phone sheet's functions (`addCategories`, `phoneCategories`, `createPhoneCategory` in apps/web/lib/phone/sheet.ts), so both apps follow the same rules.

---

**2026-12-21: After signing in, Shoebox opens the page that was asked for, kept in a short-lived cookie.**

The owner opened a preview link with a filter while signed out and landed on the plain Library after signing in (Issue #103). The sign-in redirect in `proxy.ts` now stores the page's path and address in an httpOnly cookie (`shoebox-return`, 30 minutes), and quick sign-in and `/auth/confirm` send the person there, then delete it. A cookie was chosen over a `?next=` address on the sign-in link because Supabase only sends email links back to addresses on its allowed list, and the email link has to be opened in the same browser anyway (spec 10). Only paths inside Shoebox are followed (`lib/return-to.ts`), so the cookie can't send anyone to another site.

---

**2026-12-20: The extension's Reddit capture opens at most 4 hidden pieces a round, and stops opening any as soon as Reddit shows "Your request has been rate limited".**

With up to 6 a round, a 7,623-comment post kept 824 comments in its minute, but Reddit showed "rate limited, please take a break for 98 seconds" near the end, which also blocked the owner's own reading. Reddit's message is the surest sign, and its break is longer than what's left of the one-minute capture, so the capture sends what it has instead of waiting. Text quoted inside the post or a comment is ignored.

---

**2026-12-19: While a change is still on its way to the server, closing or reloading the page asks "Leave page?" first.**

Why: every action now shows at once and the server confirms about a second later (decision 2026-12-19-1550). Closing the tab inside that second could lose a change that already looks done. The owner chose never to risk losing data, so the instant-action helper (`useInstant`, architecture pattern 14) turns on the browser's own "Leave page?" question while any change is still being saved, and turns it off again once the server has answered.

Downside accepted: the question is the browser's own plain box, and it can show if the owner closes the page right after an action. Moving around inside the app never asks, because the change keeps going.

Tests: `e2e/instant-actions.spec.ts` closes the page mid-save (it asks) and after the save (it doesn't).

---

**2026-12-19: The worker started by a save runs that bookmark's own jobs first, then the oldest due jobs as before.**

The save sheet waits for the AI's category suggestions, which need the bookmark's details first. The worker took the oldest due jobs of everyone, so behind a backlog (a big Raindrop import on live, or every preview sharing the staging queue) a new save's jobs waited minutes and the suggestions never reached the open sheet. This happened when the owner tried the save sheet on a preview. A second database function, `claim_bookmark_jobs`, claims only one bookmark's due jobs; the save's worker loops on it (details, then the suggestions they queue) before taking other jobs. The job clock and every other caller are unchanged. Chosen over a priority column on jobs, which would need every job writer to set it.

---

**2026-12-19: Favorites and Archive are filters on the Library, not places of their own.**

The owner decided that a filtered view is never its own screen. The web app's `Place` and the core `FilterPlace` no longer have `favorites` or `archive`: `/favorites` and `/archive` redirect to `/?favorite=1` and `/?archived=1`, keeping the rest of the address. The database's filter functions still accept the places `'favorites'` and `'archive'` (migrations 20261218040000 and 20261218050000); nothing calls them that way now. They are left as they are, because merged migrations are never edited, and can be dropped by a later migration that replaces those functions for another reason. The sidebar no longer counts Favorites and Archive, which saves two count queries on every page.

---

**2026-12-19: The open bookmark and its tab live in the page address (`?open=<id>&view=<tab>`), written with the browser's own history calls, not the Next.js router.**

Issue #86, spec 6.1. A reload closed the open bookmark because it lived only in the page's memory. Putting it in the address means a reload, or a copied link, shows the same bookmark on the same tab.

- The address is rewritten in place (`history.replaceState`), so opening a bookmark doesn't add a Back step on desktop. On the phone `use-back-closes.ts` still adds the bookmark's own step, and the address is written into that step.
- Going around the router means the list isn't loaded again from the server each time a bookmark or tab changes. Next.js keeps `useSearchParams` in step with these calls.
- Page, where every bookmark opens, is left out of the address (`view` only appears for Reader, Saved copy or Details).
- After a reload on the phone the browser keeps the bookmark's history mark on the current step; it is taken off before a new step is added, so Back still closes the bookmark.
- Only a bookmark that is in the loaded list can be restored. Today the list holds the first 200, the same ones that can be clicked. When paging arrives (#6), a reload may need to load the open bookmark on its own.

---

**2026-12-19: "Update available" reads one fixed release, `android-<live|preview>-latest`.**

The first version read the 30 newest releases. Every preview check also makes a release, so the app's builds soon fall out of that list, and the release list isn't strictly newest first. Now the Android workflow, for a build from main, also moves the release `android-<app>-latest` to that build (delete and create again), and the app reads only that one (`/releases/tags/android-<flavor>-latest`): one small request, whatever else is in the list. The numbered releases stay, for downloading one build by hand. While the release is being moved (a few seconds), the app finds none and simply asks again later.

---

**2026-12-19: The Vivaldi extension updates with a double-click file, not through the Chrome Web Store.**

Each extension change merged to main is built and put on the `extension-latest` pre-release (`.github/workflows/extension-release.yml`). The extension folder holds `update-shoebox.command`, which downloads that zip, swaps the folder's files and opens `vivaldi://extensions`, where the owner presses Reload.

The owner chose this over an unlisted Chrome Web Store listing (automatic updates, but a $5 fee against the spend-nothing rule, a Google review wait on every update, and a store listing and privacy page to keep) and over updating by hand (several minutes of downloading and moving files each time). The cost is a one-time macOS prompt the first time the file is opened, and one Reload click per update.

---

**2026-12-19: The "+ New" save sheet shows the AI's category suggestions by asking every second for what the background job stored, instead of asking the AI itself.**

Saving from "+ New" already runs the job worker straight after the answer: it fetches the page details, which queues `suggest_categories`, and the same worker run picks that up at once. So the suggestions are stored a few seconds after Save, made from the real title and description rather than the bare link. The sheet asks the server once a second, for up to 30 seconds, for the bookmark's title, categories and pending suggestions, and stops once no details or suggestion job is waiting. Adding and skipping reuse Review's approve and skip, so a suggestion decided in the sheet is gone from Review too, and one left alone waits there. One way of making suggestions (architecture: the AI client and the job queue), no second path.

---

**2026-12-19: The Android app updates itself from the repository's GitHub releases.**

Installing each new build by hand was slow for the owner. They chose an Update button inside Shoebox over Obtainium (another app to install and trust) and over the Play Store ($25 fee, against the no-spend rule).

- The app reads the public releases list (`api.github.com/repos/1anc/shoebox/releases`, no sign-in, at most once an hour) and offers the newest `android-<live|preview>-N` release that is newer than itself and was built from main (its notes start "Built from main,"). Builds from a branch are for trying a change and are never offered.
- Update streams the APK into an Android `PackageInstaller` session, so no file is left on the phone. Android shows its own confirm screen (it always does for apps outside the Play Store) and refuses a build not signed with the same key, so a wrong file can't replace the app.
- The app needs the `REQUEST_INSTALL_PACKAGES` permission; Android asks the owner once to allow it.
- No new library: plain `HttpURLConnection` and `org.json`, as the rest of the app.

---

**2026-12-19: Every action shows its result at once and the server confirms in the background; a failure undoes the change with a plain-English message.**

Why: the owner found that adding a tag did nothing for about a second, which felt like a bug, and asked for one way to fix this across the whole app rather than screen by screen. Each server action takes a round trip to the database and then reloads the screen's data (`revalidatePath`), which the owner felt as about a second. Spec section 1 already asked for visible feedback within 100 ms.

How: one shared helper, `useInstant` in `apps/web/app/library/instant.tsx` (architecture pattern 14), built on React's own `useOptimistic`, so no new library. It is shared like the Undo notice. The star, Archive, Move to Trash and their Undo use it first; the other actions move onto it one area at a time, in small pull requests.

Delete forever and Empty Trash already change the screen at once; the server deletes only once their Undo notice has gone, because a deletion can't be taken back. Exceptions that still wait for the server, with a "working…" state: signing in, connecting the phone or extension, imports, and results only the server can work out (AI suggestions, search results, Reader text).

Downsides accepted: for about a second the screen can show a change the server later refuses; the screen then goes back and says so. Closing the page within that moment might lose the change if the request has not reached the server yet.

Tests: browser tests slow the test server down and make it refuse (`e2e/instant-actions.spec.ts`).

---

**2026-12-19: The extension opens a Reddit post's hidden replies in the tab the owner is reading.**

After a Reddit post is saved, the extension clicks its "more replies" and "more comments" loaders in that same tab, for up to a minute, without scrolling. The owner chose this over a background tab (an extra tab flashing in the tab bar, and the post loaded from Reddit twice, which makes rate limits more likely) and over not opening them (big threads would lose most replies until a later re-capture). The one side effect is that the page can grow a little while the owner reads. If that gets in the way, the background tab is the fallback.

The server logs only counts for each capture (comments kept, comments sent, Reddit's own total, new links), so a capture can be checked without reading anyone's comments.

---

**2026-12-19: A worker hands back a job type it doesn't know (architecture pattern 1).**

All previews share one staging database, so an older preview's worker can claim a job of a type that a newer branch just added (seen with `suggest_icon`). Before, it crashed on the missing handler and the job ended up retried or failed by a worker that couldn't run it. Now it puts the job back in the queue for 10 minutes without using up a try, so a worker that knows the type runs it. On live this doesn't happen, because live runs one version.

---

**2026-12-19: On the phone, an open bookmark adds a step to the browser history, and the app's Back asks the page first.**

The owner pressed Back on an open bookmark and the app closed (Issue #64). Capacitor's app does nothing with Back by itself, so Android closed the app. On a phone an open bookmark covers the list, so it should behave like its own screen.

- The web app adds a history step (`history.pushState`, keeping Next.js's state) when a bookmark covers the list, and closes the bookmark when that step is taken off. × takes it off too, so Back never reopens a closed bookmark. This also fixes Back in a phone browser, with no app code. A wide screen adds no step: there the bookmark sits beside the list.
- The app's Back calls `window.shoeboxBack()` on the page. If the page handled it (true), that's all. Otherwise the web view goes back a page, but only to a Shoebox page and never to a sign-in step (a used sign-in link would fail). From the first page, Back leaves the app as usual.
- Not chosen: the Capacitor App plugin's back-button event. It would be a new library, and it can't tell a sign-in step from a library page.

---

**2026-12-19: AI icon suggestions are queued by the database (Issue #27 in the archived repository, spec 4.2).**

A trigger on `categories` queues a `suggest_icon` job whenever a category is created or renamed, so every way a category appears (the app, the Vivaldi extension, the Raindrop import, an approved "+ new" suggestion) gets one without each having to remember. The AI chooses only from the icon picker's own list (about 580 Lucide names), and the answer is checked against that list, so it can never suggest an emoji or an icon the picker can't show. Choosing "Change" in Review marks the AI's icon as skipped and uses the owner's pick. A new category that already has an icon gets no suggestion, and only one icon suggestion per category waits at a time.

---

**2026-12-19: A Reddit post's duplicate key is its post ID.** (Issue #61, spec 3 "Reddit links", SAVE-4.)
- The owner shared a post from a Reddit app, then shared the same post again from the browser, and got a second bookmark with no "Already saved". Apps and browsers send one post as different links: with or without its title words, a different subreddit spelling, `redd.it/ID`, or a comment's link. The duplicate check compared cleaned links as text.
- `normalizeLink` (the one URL module) now gives every Reddit post link the key `reddit.com/comments/<id>`. The server, the phone's save sheet, the Vivaldi extension and the Raindrop import all use it, so they agree. The phone and the extension pick it up with their next build; until then the server still refuses the second copy.
- Existing bookmarks get the new key in a migration (`reddit_post_key`, same rules in SQL, tested against the same examples). Where a post was already saved twice, only the first save gets the key, and the later copies keep theirs: nothing is merged or moved without the owner.
- A `/s/` share link only shows its post once followed, so the details job gives it the post's key when it follows it. If that post is already saved under another bookmark, the new one keeps its own key. Following share links before saving (so no copy is made at all) is a follow-up, because saving must never wait on Reddit.

---

**2026-12-19: The owner's private search golden set is stored encrypted in R2 and run by CI (spec SRCH-2).** The owner chose this over keeping it in the project's private files (not automatic) and over the old private repository (its Actions are off, and private runs use up the free minutes). The set is one file, `golden/private.tar.gz.gpg` in the backup bucket, encrypted with GnuPG like the backups, with its own `GOLDEN_PASSPHRASE` secret. CI's database job downloads and runs it on every pull request (`tests/golden/run-private.sh`), and the output names searches only by number, so the public logs never show what the owner has saved. No new library or service: the AWS command-line tool and GnuPG come with GitHub's machines. The downsides: a pull request from a fork has no secrets and skips it, a future careless log line could leak, and changing the set means encrypting and uploading the file again.

---

**2026-12-18: The search golden set has a public made-up half and a private real half (spec SRCH-2).** The owner chose this once the repository went public. The real searches can't be public in any form: even the words searched show what the owner has saved. So `tests/golden/` holds 30 searches over a made-up library of about 8,600 bookmarks, shaped like the real one (mostly Reddit, then Hacker News; nested categories; German and English), and CI runs them on every pull request. The owner's real searches and library run through the same test, from a private place, with output that names searches only by number. Both sets fail a change that moves an expected bookmark lower than the best place it has reached (`best`); a search that isn't found yet is a "todo" and doesn't fail, so later search work can only move things up. With today's search, both sets have about 17 to 18 of 30 at the top and 8 not found (accents, umlauts left out, typos, plurals, word forms, words only in the category or the link).

---

**2026-12-18: Every Reddit capture route ends in one core function, and the page reader runs where the page is open.**
- `packages/core/src/enrich/reddit-page.ts` reads Reddit's page (its "shreddit" elements) with the browser's own DOM, so the same code runs in the Vivaldi extension's tab and, later, in the phone's hidden browser page. It is the Phase 0 parser, in TypeScript, tested on a made-up page (`tests/fixtures/reddit/post.html`; no real post, because the repository is public).
- `packages/core/src/enrich/reddit-store.ts` keeps a capture: the post in `reddit_posts`, the comment tree as one JSON file in R2 (`<owner>/reddit/<bookmark>/comments.json`, architecture pattern 8), and the links in `mentioned_links`. A later capture adds new comments, keeps the ones Reddit didn't show this time, and keeps the text of a comment since deleted on Reddit, marked "removed on Reddit" (spec 3, re-capture). Anything a device sends is checked field by field first (`readCapture`).
- The extension's route checks with the person's own sign-in that the bookmark is theirs and that the capture is the post it links to, then keeps it through `asOwner`. Why not the person's own sign-in all the way: the comment file goes to R2, which only the server can write, and keeping the Reddit tables server-written means a device can't put anything in them unchecked.
- The extension now asks for access to www.reddit.com (spec 2.2 already allowed it), so it can read the post tab. It reads only after a save from the popup, never pages the owner just visits.

---

**2026-12-18: Empty Trash waits for its Undo notice, like Delete forever.**

- After the owner confirms Empty Trash, the rows are hidden and the Undo notice shows. `empty_trash` is called only when the notice goes without Undo, or a newer notice replaces it. If the page is closed in those seconds, nothing is deleted (the safe side).
- `empty_trash` empties what is in Trash at that moment. Something moved to Trash from another device during those seconds would go too; in the same window a new notice ends this one first, so that can't happen there.

Why: the owner chose "ask, then also Undo" for Empty Trash (design decision 110, same date). This updates the 2026-12-18 "Delete forever and Empty Trash" entry, which said Empty Trash only asks.

---

**2026-12-18: The phone keeps a copy of the saved links for "Already saved", and a repeat save can be taken back.** (Spec 2.1, SAVE-4.)
- The phone keeps every saved link with what the banner needs: its first save date, how many times it was saved, its categories and its note (`/api/phone/links`, kept in `LinkCache.java`, a small SQLite table). The spec asks for the check to be instant, even offline, so it can't wait for the server. The note is included so the sheet can show it offline too.
- The list is fetched after each upload and when the app opens, like the categories. The phone sends the version it has, and the server only sends the list again when it changed, so the phone doesn't download it every time.
- The sheet works out the link's key itself, with the same code Shoebox uses (`newItemFromShare` in `@shoebox/core/capture`), so there is still only one set of link rules. The link the owner shares is never sent anywhere to be checked.
- What's picked on the sheet after "Already saved" goes to the existing bookmark, found through the repeat save's id in its Save history. Before this, those picks waited forever, because the server only looked for a bookmark made by that save. Its note text goes below the earlier note under "Saved again on (date)", with the date from the phone, in the phone's own time.
- "Saved again · Undo" and × take the repeat save back: its Save history entry is removed and the bookmark stays. A new database rule allows removing only these entries (`saved` events made by a device's save), only by their owner. Opens and other events still can't be changed or removed.
- Not yet: a link saved on the phone while offline isn't in the copy until it uploads, and tapping the banner doesn't open the bookmark yet (both follow-ups).

---

**2026-12-18: Search results say why they matched (spec 5.1).**
- The owner searched for a word and couldn't see why one result was there: the word was only in its description (an imported excerpt), which the app didn't show anywhere.
- A new database function, `search_snippets`, takes the ids on screen and the search words. For each bookmark whose title doesn't hold all the words, it returns the first field that does (note, then description, then link) and a short `ts_headline` snippet. It runs as the signed-in user, so it only sees their own rows.
- It's a second small query after the list, for the shown results only, rather than part of `search_bookmarks`: the list and its sorting stay unchanged, and if snippets fail the list still shows.
- The matched words are marked with two private-use characters (U+E000, U+E001) instead of HTML, so the page never has to trust markup from the database.
- The Details tab now shows the description under the meta line.

---

**2026-12-18: How AI category suggestions are made and stored (Issue #26, spec 4.4).**

- A `suggest_categories` job runs after a bookmark's details arrive. Imported bookmarks and bookmarks in Trash are skipped; imports get grouped suggestions later (CAT-3).
- The AI sees categories as short numbers (c1, c2…) with their full path and up to 3 example titles, plus up to 15 of the owner's own past choices from their 500 most recent filings. Numbers keep the request small and mean the AI can't invent ids. Saved content is fenced in `<bookmark>` and the instructions say it is data, not instructions.
- Weak guesses are dropped (below 0.6 for existing categories, 0.7 for new ones), so Review stays worth reading. These numbers are a first guess, to tune once the owner has seen real suggestions.
- Each bookmark is asked once. The database refuses the same suggestion twice, so a skipped one can't return.
- Approving runs one database function (`approve_category_suggestion`) as the owner, so Row Level Security applies and the category and the link appear together. A link added this way is marked `added_by = ai`.
- The daily budget is counted per person per day in `ai_usage` (default 500 calls, `AI_DAILY_BUDGET`). When it runs out, or AI isn't set up, the job queues itself again for later instead of failing.
- The migration keeps its 2026-12-15 timestamp (`20261215093000`), because staging already ran it under that name; `db push --include-all` runs it on live even though newer migrations merged first.

---

**2026-12-18: Shoebox moves to a new public repository, with personal details kept out.** GitHub's free monthly time for the checks was nearly used up ($10.66 of $12 on 2026-12-18), and public repositories don't use it up. The owner doesn't want to spend money on the project, and wants no personal details in public. So the code moves to a new public repository, `shoebox`, starting from one clean copy with no history. The old private repository is kept as the archive, with its history, issues and discussions.
- The notes and code comments call the owner "the owner" (or "1anc", their GitHub name), never by name. They also name no email, phone model, home city or time zone, and give no facts about the owner's real library. Tests use made-up places (Paris, Norway) and the Europe/Paris time zone.
- The phone app's signing key is no longer kept in the code. It lives only in GitHub's secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), and the test app and the live app both use it. The owner chose to keep today's key (option 1 of 2), so nothing on the phone has to be reinstalled. The other option was a new key, which means uninstalling once. The Phase 0 test key was removed too, so the Phase 0 app can't be built until a key is added.
- Why a fresh copy instead of rewriting the old history: old pull requests, issues and their discussions would still show the details, and only GitHub Support can remove the hidden copies.

---

**2026-12-18: Select many (Issue #11, spec 4.5).**
- Bulk changes are server actions that take a list of bookmark ids (`apps/web/app/library/bulk-actions.ts`) and return what they changed, so Undo reverses exactly that: the category links that were new, the bookmarks that didn't have the tag yet.
- The selection bar's "last 3 categories" are remembered on the device (like the icon picker's Recent row), until the Save history (#16) can say which categories were used last.
- Undoing "Add tag" marks the new links removed, like × on a tag. A later AI tagger then won't add that tag to those bookmarks (TAG-1). That is the cautious side: AI never undoes the owner's choice.

Why: spec 4.5 and design-decisions.md (selection bar, Shift- and Ctrl-click, right-click Add to category).

---

**2026-12-18: How tags are stored (Issue #11, spec 4.3).**
- Two tables in the `organize` module: `tags` (name, aliases, merged_into, deleted_at) and `bookmark_tags` (added_by, confidence, removed_at, merged_from). Kind (format, purpose, place) waits for AI tags in Phase 3.
- Taking a tag off a bookmark marks the link (`removed_at`) instead of deleting it. That is what lets AI tags follow TAG-1 later: the tagger must skip any bookmark and tag pair that has a link, removed or not.
- Merging moves the links to the target and marks them (`merged_from`), adds the old name to the target's aliases, and marks the old tag merged. A bookmark that already had the target keeps its own link. Undo (`unmerge_tags`) moves exactly those links back. Removed links move too, so a removed AI tag stays removed.
- Removing a tag from the whole library marks the tag (`deleted_at`); its links stay, so Undo brings it back on the same bookmarks.
- Tag names keep the capitals the owner types but are unique ignoring capitals, like categories. AI tags (Phase 3) are lowercase by their own rule.
- Tags live on the Details tab with "Add tag". Rename, Merge and Remove are in the tag's right-click menu (long-press on the phone). There is no tag page: the owner decided on 2026-12-19 that a filtered view is never its own screen, so tapping a tag will filter the library instead. Until the database's filter function (Issue #13) knows tags, which is the next pull request, tapping a tag does nothing.

Why: spec 4.3 (TAG-1, aliases for near-duplicates); the database does the checks so the AI tagger and the phone can't get them wrong.

---

**2026-12-18: Each decision is its own file, and the full log pages are made from them every night.** Almost every pull request added an entry to the top of `docs/decisions.md` or under a screen in `docs/design-decisions.md`, so two open pull requests nearly always clashed there, and each needed one more update (and preview) before the owner could merge the next. Now a technical decision is a new file in `docs/decisions/` (`YYYY-MM-DD-HHMM-short-name.md`, UTC time), and a UI decision is a new file with one bullet in its screen's folder in `docs/design-decisions/`. `scripts/decision-log.mjs` joins them into the same two pages, which keep their names, so every existing link still works. CI fails a pull request that edits those pages.
- The pages are rebuilt every night by the "Decision log" workflow (or by hand from the Actions tab), not after every merge. Why: each commit to main is a Vercel deployment, and Hobby allows 100 a day; one rebuild a day costs at most one. The catch: decisions merged since last night are only in the folders until then.
- The existing entries were moved over unchanged. Their file times are placeholders that keep the old order. One 2026-12-18 entry that sat among the 2026-12-15 ones now sits with the other 2026-12-18 entries. The design decisions made before today stay as they were, in one `_section.md` per screen, because they are grouped by topic rather than by date; new ones are added after them.
- The owner chose this (option 1) over keeping decisions out of pull requests and adding them after each merge, merging docs-only pull requests in batches, and Claude merging approved pull requests.

---

**2026-12-18: Delete forever and Empty Trash (Issue #11, spec 4.5).**

- The database lets a person remove a bookmark or category for good only once it is in Trash (delete policies with `deleted_at is not null`), so no code path can hard-delete a live item (CLAUDE.md product rule 3). `delete_category_forever` removes a trashed category with the subcategories under it, deepest first; `empty_trash` removes everything in the caller's Trash. Both run as the caller, so Row Level Security applies.
- Delete forever is undoable by waiting: the row disappears and the Undo notice shows, and the delete is sent only when the notice goes without Undo (or a newer notice replaces it). If the page is closed during those 15 seconds, the item simply stays in Trash, which is the safe side. Empty Trash is the one action that asks first (spec 1).
- A category trashed together with its subcategories (same time) is one row in Trash. A subcategory trashed on its own earlier is its own row.

Why: spec 4.5 and design-decisions "Trash and first run".

---

**2026-12-18: The phone's save sheet is a bundled web page in a plain web view (Issue #18, spec 2.1).** The share is kept on the phone first, as before; then the sheet opens. It's built with React and the design system's category picker (the same one as the web app), bundled into the APK, and shown in a plain Android web view rather than a second Capacitor screen, so it opens fast and loads only its own page. The phone keeps a copy of the category list so search works offline. The picks are stored with the queued save and sent to `/api/phone/sheet` after the save itself; that call only adds categories, never removes them, and puts the sheet's text first in the note (SAVE-5). Why: one picker for every screen, no native copy of it to keep in step, and saving still never waits for the network.

---

**2026-12-18: Reader text is stored as plain blocks, not HTML (Issue #106, spec 6.1).** A `read_page` job, queued by `fetch_details` for web pages, fetches the whole page, finds the article with Mozilla Readability (the code behind Firefox's reader mode, run on the server with linkedom), and copies it into a small list of blocks: paragraphs, headings, lists, quotes, code, pictures and rules, with links, bold, italic and code inside them. Everything else is dropped. The blocks are saved in R2 as JSON with the plain text beside them, and `page_content` says where they are. Why blocks: the app draws them with its own components, so no page HTML or script can reach the screen, and no HTML-cleaning library is needed (pattern 11). Why a separate job: a slow or failing read never holds up the title. Reddit is skipped: its Reader is the saved post and comment tree (spec 3). The Reader for ordinary pages was planned for Phase 4; the owner brought it forward on Dec 15.

---

**2026-12-18: Search results can be sorted (Issue #13, spec 5.3).**
- The owner asked to keep sorting while searching (it used to disappear). The sort menu gains "Best match" while searching, picked by default for each new search. `filter_bookmarks` now uses the search's order only when the sort is `best` (a new migration); any other sort re-orders the matches.
- A sort picked during a search isn't remembered for the place, so the Library or a category keeps its own sort after the search.

---

**2026-12-18: Lists are timed on a library as big as the owner's (Issue #13, FILT-1).**
- On the preview with the owner's imported library, a sort hit the database's 8-second limit and the list stayed faded. A sort used to load the page twice: once for the new address, and again because the server set the sort cookie, which makes Next.js redraw the whole page, sidebar counts included. The browser now sets that cookie itself; only a category's sort goes to the server.
- When the list can't load, an error screen with "Try again" replaces it, instead of a list that stays faded.
- A preview check seeds about 9,000 bookmarks in about 160 categories (mostly Reddit, like a real library) and times every sort, filter and count as the test user. Any query over 1.5 seconds fails it. The server also logs any list that takes over 1 second.

---

**2026-12-18: "Last opened" sort (Issue #13, spec 5.3).**
- Sorts by `bookmarks.last_opened_at` (from open tracking, Issue #16), most recent first. Bookmarks never opened come after, newest saved first, so the sort never hides anything.
- A new migration replaces `filter_bookmarks` and lets a category remember `opened` as its sort. Like the other non-default sorts, it goes through the filter function; the plain lists are unchanged.

---

**2026-12-18: An import that merges into a saved bookmark adds to its Save history (Issue #23, spec 8.1 and 2.1).**
- When a Raindrop row matches a bookmark that is already saved, the bookmark keeps the earliest save as its own `saved_at` and `saved_via`, and the other save becomes a `saved` row in `activity_events`. If the Raindrop save is earlier, the bookmark now counts as saved by the import, and the app's own save becomes the history entry with its device. Why: this follows the owner's rule for duplicates from other sources (Issue #66: keep the earliest date, the others go to Save history) and the Save history design (first save = the bookmark itself).
- The entry's `client_save_id` is `import:<import id>:<row>`, so Undo removes exactly what the import added and puts `saved_via` back. A save already known (same time on the bookmark or in its history) adds nothing, so importing the same file again leaves the history unchanged.
- This is a new migration (`20261218021500_import_save_history.sql`) that replaces the batch and Undo functions, because the import migration had already run on staging.

---

**2026-12-18: Previews get a quick sign-in with no email (Issue #119, spec 10).** The owner found that each preview asked for the email sign-in again, which was slow, and Supabase's built-in sender allows only 2 sign-in emails an hour. Each preview has its own `*.vercel.app` address, and a sign-in can't be shared between those addresses, so a stable address wouldn't help without a paid domain.
- On a Vercel preview (`VERCEL_ENV=preview`) with `PREVIEW_SIGN_IN_EMAIL` set, the sign-in screen offers a button. The server makes a one-time sign-in token for that email with the secret key and uses it at once, the same way the extension and phone sign-ins are made (architecture pattern 10). No email is sent, and the token never reaches the browser.
- Why it's safe for live: the check is on `VERCEL_ENV`, which Vercel sets, so live refuses even if the email were set there by mistake (tests cover it). Previews only have staging's secret key. `PREVIEW_SIGN_IN_EMAIL` is set in Vercel's Preview environment only.
- What it relies on: Vercel's Deployment Protection (Vercel Authentication on previews), so only the owner can reach a preview. If that is ever turned off, remove `PREVIEW_SIGN_IN_EMAIL` first, or anyone with a preview link could sign in to staging as the owner.
- Rejected: setting up an email sender now (still one email per preview, and a new service; stays Issue #63), a test password on staging (separate sign-in settings for staging and live, and still typing per preview), turning off Vercel's protection (makes previews public).

---

**2026-12-18: Opens and the Save history (Issue #16, spec 2.1 and 6.2).**
- The first entry of the Save history is the bookmark itself (`saved_at`, `saved_via`). Only repeat saves become `saved` rows in `activity_events`. Why: every bookmark already has its first save, so nothing is copied into a new table, imports need nothing extra, and a backup restore can't create doubles (a database trigger that wrote a first-save row on every new bookmark would have added rows during a restore and broken its row-count check).
- Opening a bookmark goes through one database function, `record_open`, which updates `last_opened_at` and `open_count` and keeps an `opened` event together. It runs as the signed-in person, so Row Level Security applies, and it skips bookmarks in Trash.
- In the web app, the owner opening a bookmark (clicking it in the list, or "Open it" after saving it again) is one open. A new save that shows itself in the panel right after saving doesn't count, or every save would look opened and "saved but not opened" would mean nothing. "Open original" from the page doesn't count again, so one look isn't counted twice. Every later open counts, with no time window. Why: simplest rule that gives honest numbers for "forgotten" (Rediscover) and "saved but not opened" (Insights). If counts look inflated in use, a time window can be added later.
- A repeat save carries the device's save id, and the database keeps it once (SAVE-10), so a retried repeat save doesn't add a second entry.
- The Inbox view is made again in the same migration, because a view's `b.*` doesn't pick up new columns by itself. Any later migration that adds bookmark columns the Inbox needs must do the same.

---

**2026-12-18: Early builds of the live Android app use the test key until the live key is set up.** The owner merged the app's first part to try it on their own library (Vercel previews are private, so the phone can't reach them). The live app ("Shoebox") is built by hand from `.github/workflows/android.yml` (choose "live"). Until its own signing key is in GitHub's secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`), it is signed with the test key kept in the repo. Android only installs an update signed with the same key, so moving to the real key means uninstalling the early build once; open the app first so every save on the phone has uploaded. Why: The owner can start saving from their phone now, and the key can be made calmly later.

---

**2026-12-18: Staging takes the migrations of every open pull request.** Several threads now work in parallel, and each pull request's migrations reach the one staging database. A second pull request's `supabase db push` then refused to run, because staging held a migration that branch didn't have, so its preview lacked its tables. The staging run of `database.yml` now first copies in the new migration files of all other open pull requests (in the run only, never committed), and `db push` uses `--include-all`, so a migration with an earlier date that arrives later still runs, on staging and on live. Staging is therefore main plus every open pull request. If a pull request is closed without merging after its migration reached staging, that migration has to be marked reverted on staging by hand (`supabase migration repair --status reverted <version>`). Split out of PR 95 into its own pull request so it can be merged first; open pull requests then need main merged in.

---

**2026-12-18: A Reddit post's saved copy is made on the phone (spec 8.3).** The owner chose this after Phase 0 showed Reddit blocks GitHub's machines. The phone's invisible browser already has the whole page open, with comments loaded, when it captures the comments, so it saves that page too. Rejected: no saved copy for Reddit (Reader only), and keeping the cloud's single try (which would almost always fail).

Why: it's the only place Reddit lets us in, and it costs almost nothing extra.

---

**2026-12-18: Phase 0 results (Issue #2, measured on the owner's foldable Android phone, Android 17).**
- `SAVE-1` passes. A native share screen ("Shoebox fast") closes in 11–90 ms when the app is already running and 102–119 ms from a cold start. The Capacitor web-view share screen ("Shoebox web") takes 167–317 ms warm and 395 ms cold. Both are under 1 second, but native is 3–4 times faster, so the real app's share screen is native (as PR 107 already does).
- `RED-1` passes: 10 of 11 different posts got the right title, subreddit, body and images (text, link, image, gallery and video posts). The one failure was a post read while Reddit was rate-limiting the phone after our own early test bursts.
- `RED-2`: Reddit's JSON pages (403) and old.reddit.com (a "Welcome to Reddit" page) no longer work from the phone. The www.reddit.com page only includes the first 10 comments, and its "load more" requests only answer Reddit's own page. What works is an invisible browser on the phone that opens the post and taps every "load more": r/bald reached the 1,000-comment cap (1,028 of 4,935) in 29 seconds with 9 requests, 5 reply levels and no lost replies. Other threads got 169 of 211, 188 of 232 and 270 of 285 comments. One thread stopped early (30 of 543, r/travel) for an unknown reason. Replies behind "Continue this thread" links (separate pages) are not followed yet.
- `RED-3` passes: links in comments are found (123 on one test thread).
- `RED-5` fails: Reddit answers GitHub's machines with "403 blocked" for www and old pages, including the owner's real post links. A Reddit saved copy has to come from the phone (or the Vivaldi extension).
- Reddit rate-limits the phone (429) after about 25 fast requests and for a while afterwards. Capture must stay gentle: one page load plus the page's own loaders, never bursts, and stop at the first 429.
- A Reddit share link (`/s/…`) sometimes returns a tiny page instead of the post. A retry a few minutes later worked.
- A save made after more than 3 days without opening the app ran its background job 52 ms later. Background check-ins ran every 15–30 minutes for 4 days with battery set to "Unrestricted". All exact-alarm reminders (2 minutes, next day 09:00, 3 days 09:00) fired 0 seconds late, in the phone's local time zone.
- Only nature.com, of the owner's most-saved sites, allows being shown inside the web app's Page tab (Issue #53).

Why: these numbers decide how Phase 2 builds the share screen and Reddit capture (Issue #21), and they close the spec's open question about paid Reddit options, which aren't needed.

---

**2026-12-18: The cloud snapshot batch skips Reddit links (Issue #28, spec 8.3).** The owner decided that the phone makes a Reddit post's saved copy, from the page its hidden browser finished. Why: Reddit answers GitHub's machines with 403 errors (Phase 0). `snapshot_candidates()` leaves out bookmarks of type `reddit` and links on `reddit.com` or `redd.it`, so no GitHub minutes are spent on them and no failed rows pile up.

---

**2026-12-15: The Vivaldi extension is built with Vite, keeps the saved-links list itself, and queues saves it can't send.**
- Built with Vite (already in the project under Vitest) and Chrome's type definitions. The owner approved both. The extension is TypeScript and reuses the shared link rules (`@shoebox/core/url`) and the design system, so nothing is copied.
- The "already saved" mark: the extension downloads the list of saved links (in their duplicate-spotting form) after connecting and every 30 minutes, and checks each tab itself. Rejected: asking Shoebox about every page the owner opens, which would send their browsing to the server.
- A save that can't reach Shoebox is kept in the extension's storage and retried every minute and whenever the popup opens, like the phone's offline saves (spec 2.1).
- The toolbar mark's colour is worked out from the brand dials in `tokens.css`, because the browser's badge can't read CSS.

---

**2026-12-15: How the Android app is put together (Issues #17 and #18, spec 2.1 and 10).**
- **Two parts in one app.** The app's own screens (start, connect, and next the save sheet) are a small React page in `apps/android/src`, built with Vite (already approved for the extension) and bundled into the APK, so they open offline and reuse the design system. The library is the Shoebox web app, opened in the same web view, so it needs a connection for now; the phone's offline copy of the library is later Phase 2 work. The owner is asked to confirm this order.
- **Sharing doesn't wait for a web view.** A share lands on a small native Android screen that writes the save to the phone's own database (Android's built-in SQLite, no extra library) before any network call, then shows "Saved · Undo" and closes. Phase 0 measured about 120 ms from a cold start for this kind of screen, against about 400 ms for a web view. The full save sheet (categories, note, Cancel) is the next change; it opens over the same flow.
- **No `send-intent` plugin.** The app receives shares itself (a few lines of Android code). Phase 0 found the plugin renamed and needing a patch to build with Capacitor 9, so it is one dependency fewer.
- **Uploading.** An Android background job (WorkManager, named in the architecture) sends saves in order whenever there is a connection, with growing waits between tries, and keeps them across restarts and days without opening the app (SAVE-2). Each save gets its id on the phone (UUID v7), so a save sent twice is kept once (SAVE-10). Undo marks the save on the phone; the job then asks Shoebox to move it to Trash, or never sends it. Undo after sharing a link that was already saved changes nothing, because only the bookmark a save created can be taken back.
- **Sign-in.** Like the extension, the app gets its own sign-in from the web app, so no email sender is needed yet (Issue #63; the owner is asked to confirm). The connect page makes a one-time token for the signed-in person's own email and opens the app with it (`shoebox://connect`). The app swaps it at `/api/phone/session` for its own session plus a second one-time token that signs in the web view. Separate sign-ins, because Supabase lets each refresh token be used once. The session is encrypted with a key from Android's secure key store. If the web view ever lands on the sign-in screen, the app signs it in again from its own session (`/api/phone/web-sign-in`).
- **Only Shoebox's own addresses are trusted.** Any web page could open a `shoebox://` link, and a fake one could point the app at another server to collect saves. So the live app accepts only live Shoebox, and the test app only live and this project's Vercel previews (`Sites.java`, with tests).
- **Two versions side by side.** "Shoebox" (live) and "Shoebox test" (`app.shoebox.preview`, a Vercel preview with the staging database) have different app ids and link schemes, so a test build never touches live data and never replaces the real app. Test builds are signed with a throwaway key kept in the repo, so each installs over the last. The live app's key goes in GitHub's encrypted secrets before its first build (architecture pattern 12).
- Rejected: loading the library from a bundled copy now (needs the offline database first, much bigger); saving from the web view's JavaScript (slower start, and lost if the web view is killed mid-save); typing the emailed 6-digit code (needs a new email service, Issue #63).

---

**2026-12-15: Reddit titles on the server (bug #72, spec 3 route 3).** Reddit blocks or limits servers (Phase 0), and answered Vercel with a general page titled "Reddit", which became the bookmark's title. Now the details job handles Reddit links on their own (`packages/core/src/enrich/reddit.ts`):
- It tries once and never fails the job, so Reddit isn't asked again ten times (spec 3: "the server tries once"). Order: a share link is followed to its post, then Reddit's oEmbed address for posts, then the page. General titles ("Reddit", "Reddit - Dive into anything", block pages) count as no title.
- If Reddit says nothing useful, the title is made from the link: posts carry their title words in the address, lower case and sometimes cut short. The subreddit becomes the site name, so the list shows where a post is from. Such a post is marked "needs details", which the phone or Vivaldi capture fills in later (Phase 2).
- Subreddit and user links are complete from the link alone ("r/Sourdough").
- Tried on a preview (2026-12-15): Reddit's oEmbed address answered Vercel's server (200) with the post's title, while the subreddit page itself came back as a general page. So most posts should get their real title; the address is the fallback if Reddit starts refusing oEmbed too.
- Why not wait for the phone capture: Reddit links saved on the web or before Phase 2 would keep showing a bare address or "Reddit". Rejected: retrying Reddit from the server on the normal schedule, which only adds blocked requests.

---

**2026-12-15: The job clock keeps its address and secret in the database (Issue #61, architecture pattern 1).**
- Supabase Cron runs `job_clock_tick()` every minute. It calls the worker (`/api/jobs/run`, through `pg_net`) only when a job is due, so most minutes cost nothing.
- The shared secret is made at random by the migration and kept in Supabase Vault. The app checks a call's secret by asking the database (admin key, `job_worker_secret_matches`). Why: no new secret for the owner to make and paste into Vercel and Supabase, and it can't leak from code or settings. Rejected: a `JOBS_SECRET` environment variable copied into both places by hand.
- The live app writes its own address into Vault the first time its worker runs on a server (`VERCEL_PROJECT_PRODUCTION_URL`). Why: the migration can't tell live from staging, and nobody edits a database by hand. Staging has no fixed address, because previews come and go behind Vercel's sign-in wall; the preview check points staging's clock at the preview it checks, with Vercel's bypass code. Between checks, staging's clock calls the last checked preview, or nothing.
- A job left "running" for 5 minutes is claimed again. Before, a worker cut off by Vercel's time limit left its job "running" for ever, never retried.

---

**2026-12-15: The AI client calls Gemini's REST API directly, and starts on Gemini 3.5 Flash-Lite (Issue #26, architecture pattern 2).**
- Model: Google's deprecations page (checked 2026-12-15) says Gemini 2.5 models are now served only to people who used them recently, and recommends 3.5 Flash-Lite for new projects. Shoebox's key is new, so the default is `gemini-3.5-flash-lite`. It is one setting (`AI_MODEL`), so it can change without code. Whether this model is on the free tier for this key is checked in AI Studio when the key is made; Google publishes no free-tier numbers outside AI Studio.
- No library: the client uses `fetch` and Gemini's JSON-only answers (`responseJsonSchema`). Every task still checks the answer itself, because a model can ignore the shape.
- The Claude Haiku fallback isn't built yet. It would use Anthropic's official library, which needs the owner's OK, so it is added only when it is needed (the setting `AI_PROVIDER` already exists).
- Rate limits: a wait of up to 20 seconds is waited out inside the call. A longer one, or a used-up daily budget, goes back to the job queue with the time to try again, so nothing fails because of a limit.

---

**2026-12-15: Filters and sort run in the database (Issue #13, spec 5.2 and 5.3).**
- Two SQL functions in the `search` module do all the work: `filter_bookmarks` (the list) and `filter_counts` (the number next to every option, FILT-2). Both run as the signed-in person, so Row Level Security keeps each person to their own rows. They share one helper, `filter_rows`, so the list and the counts can't disagree.
- A count shows what choosing that option would give: every other filter that is on still applies, but not the option's own group. So with Reddit chosen, "Videos 12" means 12 more if Videos is added (options in one group are "any of"; different groups must all match).
- Filters live in the page address (`?type=video&date=week`), so a filtered list survives a reload, Back and sharing a link between the owner's devices. The address is read and written only by `packages/core/src/search/filters.ts`.
- Dates count in the owner's own time zone ("Today" starts at their midnight). The browser tells the server its time zone in a cookie; until `profiles.time_zone` exists, that is the only source.
- Each category remembers its sort in a new column, `categories.sort_order`. The Library and the Inbox remember theirs in a cookie on each device, because there is no settings table yet. Random keeps the same order until the owner picks Random again (a "shuffle" in the address), or for the day.
- With no filters and the default sort, the list loads exactly as before; the filter function is used only once a filter or another sort is chosen. Why: the existing lists stay untouched in this change (CLAUDE.md, "never mix a refactor with a behaviour change"). A later PR can move them over.
- Speed: on 9,000 made-up bookmarks with 160 categories, `filter_counts` takes about 95 ms and `filter_bookmarks` about 50 ms on a plain Postgres (FILT-1 asks for about 300 ms for the whole update).
- Favorites and Archive (#11) are places like the Inbox, so filters and sort work inside them too (a second migration, 2026-12-18); inside Archive, only archived bookmarks show and the Archived switch is hidden.
- Favorites is also a filter (`?favorite=1`), so starred bookmarks can be narrowed down anywhere; the owner asked for it on 2026-12-18. Adding it changes what `filter_rows` returns, so a third migration drops and makes the three functions again (they hold no data).
- Not yet: Tags (#11), Unread, Reminders, Has highlights and "Last opened" sort (#16) join as their features land; "Manual order" comes with dragging. Typed `#tag` comes with tags.

---

**2026-12-15: How the Raindrop import runs (Issue #23, spec 8.0 and 8.1).**
- The file is read in the browser with the shared rules in `packages/core/src/import/raindrop.ts`, so the dry run needs no upload and shows exactly what the real import will do (`IMP-4`). The CSV reader is a small one written here, rather than a new library.
- The rows are uploaded into `import_items`, each with its original row and its planned outcome. The background worker then turns them into bookmarks with one database function, `import_raindrop_batch`, 1,000 rows per job. Doing the work in the database keeps each step to one call: a library of about 9,000 bookmarks took about 3 seconds on a test database, against several minutes for one call per bookmark.
- The worker reaches that function only through the owner-scoped helper (`asOwner(...).rpc`, architecture pattern 10), and the function itself refuses an import that isn't that owner's. Signed-in people can't call it.
- Until Supabase Cron runs the worker every minute (Issue #61), the worker is started when the import is queued and again by the import screen while it checks progress, so a closed page can leave an import waiting until the screen is opened again.
- Undo is the owner's own action, so the bookmarks and categories an import made are removed for good (CLAUDE.md product rule 3). Merged bookmarks get back their title, description, note, saved date and Raindrop id. Imports are undone newest first, so "exactly as before" (`IMP-6`) holds.
- Two Reddit links to the same post in different forms (`www.reddit.com/…/_/` and `old.reddit.com/…/slug/`) are still two links to the URL module, so about 60 of the owner's rows come in as separate bookmarks. Recognising Reddit posts belongs in the URL module and the duplicate finder (spec 8.5), not the import: Issue #99 (idea).

---

**2026-12-15: Favorites, Archive and Move to Trash for bookmarks (Issue #11, spec 4.5).**
- A star is a column on the bookmark (`is_favorite`), not a category or tag, so starring never touches where a bookmark lives. Archive keeps `status = 'archived'` and Trash keeps `deleted_at`, both from the first migration. Archiving or trashing keeps every category link, tag and note, so Undo and Restore bring the bookmark back exactly as it was.
- Favorites and Archive are places with their own address (`/favorites`, `/archive`), like the Inbox, listed under Quick filters in the sidebar with counts (spec 1b). Searching inside Archive searches archived bookmarks only; the Library's search leaves them out (spec 4.5). The Filters panel (Issue #13) adds the same options as filters separately.
- One Undo notice for the whole frame (`apps/web/app/library/undo.tsx`), shared by category and bookmark changes, so two notices never sit on top of each other. A failed change shows its plain-English reason in the same place, without Undo.
- In the browser tests, changes to the made-up bookmarks are kept in the test server's memory, separately for each test (a `shoebox-test` cookie), because tests run side by side.

Why: spec 4.5 and rule 3 of CLAUDE.md (nothing is removed without the owner's action).

---

**2026-12-15: How a saved copy is made (Issue #28, spec 8.3).**
- The batch runs every 4 hours on GitHub Actions (`snapshots.yml`). It first asks the database `snapshots_due()` with a plain web request, before installing anything, so an idle run takes seconds. Why: GitHub bills each run by the minute, and most runs find nothing new.
- Each copy is made with Playwright's Chromium (approved for Phase 0 on 2026-12-14, already used for browser tests) and our own small inliner (`jobs/snapshots/serialize.ts`, `capture.ts`), not a tool such as SingleFile. Why: no new library or licence, and the rules that matter to us (no scripts, a size budget, no private-network requests) are easy to see and test. It keeps changes the page's scripts made, open shadow roots (web components, as on Reddit) and script-made styles.
- Pictures, stylesheets and fonts go inside the file up to 3 MB per copy; pictures past that are left out. Why: R2's free 10 GB must hold copies of about 9,000 bookmarks plus other files. The owner approved 3 MB on 2026-12-18.
- The copy carries its own Content-Security-Policy (no scripts, no outside requests) in a `<meta>` tag, because R2 can't send custom headers. The Saved copy tab adds a sandboxed frame around it.
- The job's TypeScript runs directly on Node 22 (which strips types itself) with a 10-line resolve hook (`jobs/snapshots/register.mjs`) for the shared packages' imports. Why: no build step and no extra library.

---

**2026-12-15: The snapshots table is the snapshot batch's own to-do list (Issue #28, spec 8.3).** Each `snapshots` row waits, runs and ends done or failed, with its own tries and retry time, instead of a row in `jobs`. The batch claims rows through `claim_snapshots`, which first adds a waiting row for every live link that has no page copy yet (imported bookmarks are left out: their copies come from Raindrop first, Issue #29). Why: the data model already gives `snapshots` a status, tries and an error; a second row in `jobs` would hold the same facts twice; and the minute worker, which claims every due row in `jobs`, must never pick up headless-browser work. A failed copy is retried after about 4 hours, a day and 3 days, because the batch only runs every few hours anyway. A row left "running" for over an hour (a run that died) is claimed again. A `snapshots_due()` count lets the scheduled workflow stop at once when nothing is due, so an idle run costs almost no GitHub minutes.

---

**2026-12-15: How files are stored in R2 (architecture pattern 3).** Every file goes through `packages/core/storage`, under `<owner>/<area>/<bookmark>/<name>`, so each person's files sit under their own folder and can be exported or removed together. Each environment has its own bucket (`shoebox-files-staging` for previews and development, `shoebox-files-live` for production) and its own R2 key, which can't reach the backup bucket. Requests are signed (AWS Signature Version 4) by the small `aws4fetch` library (MIT, no other libraries), which the owner chose over hand-written signing code; tests check it against Amazon's published examples. The full AWS S3 library was not used: it is far bigger than the few calls we need. Links to files are short-lived signed links, because R2 stays private (pattern 12).

---

**2026-12-15: Category icons come from a generated list of Lucide icons (spec 4.2).** `packages/ui/scripts/icon-catalog.mjs` writes `packages/ui/src/shoebox/icon-catalog.ts`: about 580 Lucide icons suited to categories, each with a group and search words from Lucide's own tags (read from the `lucide-static` package of the same version, which is only downloaded to run the script, not installed). Why a curated list and not all ~2,200 icons: most of the rest are arrows, text and layout symbols or variants (crossed out, with a plus), which make poor category icons and clutter the picker. Why static imports: category icons show in the sidebar and on every bookmark row, so they must be there on first paint. The cost is about 130 KB (compressed) of JavaScript, downloaded once and then cached; if it ever feels slow, the picker's list can be loaded only when it opens. A database rule (`categories_icon_is_lucide_name`) refuses emoji and anything that isn't an icon name.

---

**2026-12-15: A migration that has run on staging is never edited, even before it merges.** Staging records each migration file by name and runs it once. The categories migration was changed after its PR had already updated staging, so staging missed two functions and the next preview failed to load. A follow-up migration (`20261215020000_category_functions_again.sql`) re-creates them with `create or replace`, which changes nothing on live. From now on, a change to an open PR's migration goes in a new migration file.

---

**2026-12-15: Nightly backups run on GitHub Actions, with tools already on GitHub's machines (Issue #15, spec 8.2).**
- A scheduled workflow (`backup.yml`) exports the live database with `psql`, compresses it, encrypts it with GnuPG (AES-256) and uploads it to R2 with the AWS command-line tool. All of these come with GitHub's Ubuntu machines, so no new library or service is added. It reaches the database through Supabase's connection pooler, like `database.yml`.
- This replaces the plan of running backups on the minute worker (architecture pattern 1). Why: the worker would need an S3 library and a second database key in Vercel, and a Vercel function has a short time limit. GitHub Actions already holds the database passwords. A run takes about a minute, so 30 nights cost about 30 of the roughly 2,000 free minutes a month.
- The backup is one JSON file covering every table in the public schema, parents before children, with each row's `owner_id` and a list of owners (id and email). Tables added later are included without changing the backup. The `jobs` queue and generated columns (the search index) are left out.
- A restore matches each owner by email, because ids differ between live and staging. It replaces only those people's rows, adds rows parents first, and checks every table's row count inside one transaction, so a failed restore changes nothing. A column in the backup that the database lacks stops the restore, so nothing is dropped quietly.
- The backup reads every person's rows with the database password. It is the one admin-level read outside the owner-scoped helper (CLAUDE.md product rule 5, architecture pattern 10). It runs only in the backup workflow, never in the app, and it keeps every row's owner. Per-person backups for the shared hosted option (spec 10) are later work.
- Until Settings › Background work exists (Issue #34), a failed scheduled run opens a GitHub Issue labelled `bug` and `sev:urgent`.
- Each table's rows go in with one statement, so a table that points at itself (such as nested categories) works too: Postgres checks those links at the end of the statement. The backup test (`supabase/tests/backup.sh`) runs in CI on every pull request.

---

**2026-12-15: How categories are stored (Issue #9, spec 2.4 and 4.1).**
- Two tables, `categories` and `bookmark_categories`, in the `organize` module. The database itself refuses a 4th level, a category inside itself, a duplicate name among siblings, a link between one person's bookmark and another person's category, and any hard delete. The screens use the same rules from `packages/core/src/organize.ts` only to decide what to offer.
- Names are unique among siblings ignoring capitals and spaces at the ends, so "Food" and "food " can't sit side by side.
- The Inbox is computed, never stored: the `inbox_bookmarks` view lists live bookmarks with no live link to a live category.
- Moving a category to Trash keeps its bookmark links. Its bookmarks with no other live category show in the Inbox, and leave it again on restore. Everything trashed in one go shares one time, so a restore brings back exactly that group, and not a subcategory that was trashed on its own earlier.
- Restoring a category whose parent is still in Trash puts it at the top level, rather than refusing.
- Taking a bookmark out of a category marks the link (`deleted_at`); putting it back reuses the same row, so `added_by` history stays in one place.

Why: spec 4.1 asks for restore with links and the Inbox rule in 2.4; doing the checks in the database means the phone, the extension and the import can't get them wrong.

---

**2026-12-15: The Vivaldi extension gets its own sign-in, made by the web app, and talks only to Shoebox's own address.**
- The owner opens `/extension/connect` in Shoebox (where they are already signed in) and presses Connect. The server makes a new, separate sign-in for them and the page hands it to the extension. The extension then calls Shoebox's `/api/extension/*` with it, and Row Level Security limits those calls to their own rows, as in the web app.
- Why a separate sign-in and not a copy of the web app's: Supabase lets each refresh token be used once. If the web app and the extension shared one, the second to use it would sign both out.
- Making it needs the admin key, used for one thing only: a one-time sign-in token for the signed-in person's own email, used at once on the server and never sent anywhere. It reads no tables.
- Saving from the extension goes through the same `saveItem` as "+ New" (`apps/web/lib/capture/save.ts`), so both follow the same rules (clean links, duplicates, notes added never replaced, the job queue).
- Rejected: calling Supabase straight from the extension (the extension would need its own copy of the saving rules and couldn't start the background worker at once), and the web app's cookies (previews and Vivaldi's cookie rules make this unreliable).

---

**2026-12-14: A note edited on two devices keeps both texts, stamped, with no banner (replaces point 7 of the earlier offline-conflict entry, for notes only).**
- When the same note is changed on two devices before they sync, both texts stay in the note, oldest first, each under a small grey "device · time" stamp. There's no "2 versions" banner and no picker.
- Why: The owner chose this (option 2 of 3) after asking when the case happens. It never loses text and asks nothing of them. Rejected: newest wins with the older text in history (an edit could vanish unnoticed), and an automatic line merge with a banner only for real clashes (more work; could come later).
- Other fields still use "latest change wins".

---

**2026-12-14: The `sampleLibrary` switch is removed (Issue #5).** The owner has tried saving on the preview, so the made-up bookmarks are no longer needed outside tests. A copy without Supabase now shows an empty library. The browser tests still need bookmarks to click on and they run without Supabase, so the same made-up bookmarks became test data (`apps/web/app/library/test-library.ts`), shown only when `SHOEBOX_TEST_LIBRARY` is `1`. Only `playwright.config.ts` sets it. This is test data, not a feature switch: previews and live never set it. The feature-switch helper stays, with no switches in it, ready for the next one.

Why: the 2026-12-14 entries on the app shell and on "+ New" said the switch goes once the owner has tried saving (CLAUDE.md "Changing things safely", rule 6).

---

**2026-12-14: The app's server code runs in Frankfurt (`fra1`), next to the database.** Vercel ran it in Washington (`iad1`, its default), while both Supabase projects are in Frankfurt. Every page load and every search then crossed the Atlantic several times (checking who is signed in, then the query), which made search feel slow (the owner, trying PR 76). `apps/web/vercel.json` now sets the region. The free Hobby plan allows one region of our choice.

Also, while the server searches, the list filters the bookmarks already on screen (`apps/web/app/library/quick-filter.ts`, plain "every word appears" matching). It is only a placeholder for the moment before the server answers, not a second search: search stays server-only (gap review D5), and the server's results always replace it.

Why: spec 5 asks for results in about 300 ms; architecture "Where things run".

---

**2026-12-14: Library search for the thin slice (Issue #5).** Search uses the database's full-text search, as the signed-in person, so Row Level Security applies. The box sends the words 150 ms after the last keystroke, and they go into the address (`?q=`), so a search survives a reload. The full search screen (filters, snippets, ranking rules, the golden set) is section 5's own work.

---

**2026-12-14: Claude checks previews in a real browser before the owner tries them.** A GitHub workflow (`preview-check`) opens a Vercel preview, signs in as a test user in the staging database with a one-time link made by the staging secret key (no email), saves an article, a YouTube video, a repeat and a note, and checks that details arrive without a reload. Screenshots go to a pre-release. It runs on request when a PR is ready, not on every push, to save GitHub minutes. It can't check the sign-in email itself, and sites such as Reddit may treat GitHub's machines differently from the owner's phone, so those stay for the owner. The owner agreed (2026-12-14) after seeing these limits.

---

**2026-12-14: The first background job: fetching details (Issue #5, spec 2.3).**
- Each job type is listed once in `packages/core/src/jobs.ts`, with its runner and retry timings (1 minute, 10 minutes, 1 hour, then daily for 7 days; "needs details" after the quick retries).
- Right after a save, the app runs the worker in the same server call, after the answer has gone back to the browser (Next.js `after`), so saving never waits. Retries run whenever the worker next runs. The every-minute Supabase Cron call that also picks up retries is its own follow-up Issue.
- The worker uses the admin key only to claim jobs; everything else goes through `asOwner` (`packages/db`), which adds the owner to every read and change and can't move a row to another owner.
- Details are read from the page's `<head>` with a small built-in reader (OpenGraph, meta tags, `<title>`), with no new library. Readable page text (Reader, `page_content`) comes with its own feature.
- The fetcher refuses private and local network addresses, also after each redirect, and stops after 20 seconds (architecture pattern 11).
- YouTube and Vimeo are asked through oEmbed, their official "describe this link" address, because their pages don't give simple readers a title (Issue #70).
- While a bookmark says "Getting details", the library reloads itself every 3 seconds for up to 90 seconds, so the title appears without a manual refresh.
- Saving a link that is already saved adds any new note text below the old note and says "Already in your library" in the "+ New" box, with an "Open it" button (Issue #73, spec 2.1). The full "Already saved" banner and Save history come with the save sheet.

Why: architecture patterns 1, 10 and 11, and product rule 1 (saving never waits).

---

**2026-12-14: "+ New" and the first real library (Issue #5, NAV-1).**
- "+ New" writes the bookmark straight away as the signed-in person, then queues a `fetch_details` job. A link shows its address and "Getting details" until the job fills in the title.
- The URL module (`packages/core/src/url.ts`, architecture pattern 5) holds the list of tracking codes, the duplicate key and the link finder. The rule for what "+ New" text becomes lives in the `capture` module (`packages/core/src/capture.ts`), so the share sheet and the extension reuse it.
- Saving the same link twice opens the bookmark already saved instead of making a second one. The "Already saved" banner and the Save history come with the save sheet (Phase 2) and the extension.
- The `sampleLibrary` switch now only applies when a copy has no Supabase (the browser tests, and previews before setup). It is removed once the owner has tried saving on the preview.

Why: spec 1b and 2.1 ("+ New" follows the share sheet's rule), architecture patterns 1 and 5.

---

**2026-12-14: Sign-in uses a link only until Shoebox has its own email sender (Issue #63).** Supabase's free plan refuses changes to its sign-in email while the project uses Supabase's built-in email sender, and the built-in email holds only a link. The owner chose link-only for now over setting up a new email service. The link works only in the browser that asked for it (Supabase's PKCE check). The 6-digit code is needed for the phone app, so an email sender is set up before Phase 2; our email template is already written and switched off in `supabase/config.jsonc`. The sign-in settings script sends the sign-in rules on their own, so they apply either way.

---

**2026-12-14: How sign-in works (spec 10, Issue #5).**
- The sign-in email holds a link and a 6-digit code. The web screen offers both: type the code, or open the link on the same device. The Android app will use the code.
- Invite-only from day one: new sign-ups are switched off in Supabase, and signing in never creates an account. The owner adds people in the Supabase dashboard until invites are built (Phase 7).
- Supabase's sign-in settings and the email's wording live in the repo (`supabase/config.jsonc`, `supabase/templates/`) and are sent to staging and live by the same GitHub workflow as migrations, so nobody changes them by hand and a self-hosted copy gets the same setup. A small script (`supabase/push-auth-settings.mjs`) sends only the sign-in part, through Supabase's Management API. `supabase config push` was tried first, but it reads every project setting before changing any, so its token would need read access to the whole project.
- A Next.js proxy (`apps/web/proxy.ts`) keeps the sign-in fresh and sends signed-out visitors to the sign-in screen. Until Supabase is set up for a copy, it lets everything through, so previews without a database still show the sample library.
- The rules of the sign-in screen (email and code checks, plain-English error messages) live in the `accounts` module (`packages/core/src/accounts.ts`), free of Next.js, so the Android app can reuse them.

Why: spec 10 asks for an email link plus a code, invite-only sharing and settings kept out of the code. Keeping Supabase's settings in the repo follows the same rule as migrations.

---

**2026-12-14: How the database is set up and changed (Issues #4 and #5).**
- Two free Supabase projects in Frankfurt: `shoebox-staging` for previews and tests, `shoebox-live` for the owner's real bookmarks. Previews and a developer's computer use staging; only the live site uses live.
- Migrations reach the databases only through GitHub Actions: a pull request that changes `supabase/` updates staging, merging updates live. Staging may briefly hold a migration that is later changed before merge; that is fine because staging holds no real data.
- The database privacy checks (`supabase/tests/`) run on a plain Postgres in CI, with a small stand-in for Supabase's sign-in schema. Claude's cloud sessions can't reach supabase.co, and this needs no extra library or paid service.
- The first migration holds only `bookmarks` and `jobs`, with the columns the thin slice needs. Later migrations add the rest of the data model as each feature is built, which keeps each change small and reviewable.
- The owner approved three new tools (2026-12-14): `@supabase/supabase-js` (talks to the database), `@supabase/ssr` (keeps a person signed in across pages in Next.js) and the Supabase CLI (applies migrations, generates the database types). All free and made by Supabase.
- The database types (`packages/db`) are generated from the migrations on the same plain Postgres, so CI can check they're up to date without reaching Supabase. Fixed lists (bookmark type, job status, ...) are database enums so the types know every allowed value.
- Supabase's CLI now keeps its settings in `supabase/config.jsonc` (version 3 changed from `config.toml`).
- Search for the slice: a Postgres full-text index with the `simple` dictionary (no English-only word stemming, so German and English both work), each typed word matching as a prefix. The real ranking rules come with section 5.

Why: The owner wants staging and live kept apart (spec 8.0, CLAUDE.md), every database change to be a reviewed migration, and the privacy rule (`MU-1`) tested from the first table.

---

**2026-12-14: Phase 0 test setup.**
- The test app has two share targets, so their speed can be compared on the owner's phone: "Shoebox fast" (a tiny native Android screen, no web view) and "Shoebox web" (the Capacitor web view with the send-intent plugin, now published as `@mindlib-capacitor/send-intent`).
- The phone's background job reads each Reddit post three ways (Reddit's JSON pages, old.reddit.com, www.reddit.com) and keeps the raw answers, so Phase 0 shows which way works from a phone.
- The cloud snapshot test uses Playwright, a free headless-browser library (the owner approved). Phase 4's snapshot job is expected to use it too.
- The test APK is signed with a throwaway key kept in the repo (`phase0-test-only.keystore`), so each new test build installs over the last one without losing test data. It is never used for the real app, whose key lives in GitHub's encrypted secrets.
- Test builds are attached to GitHub pre-releases named `phase0-build-N`, so they can be downloaded on the phone.

Why: Phase 0 must measure, not guess, before the real app is built.

---

**2026-12-14: The app shell is built before saving works, with made-up bookmarks in previews.** The library, sidebar and bookmark panel (#46) are built now with a sample library, behind the first feature switch, `sampleLibrary` (pattern 13, `packages/core/flags`). It is on in previews and on a developer's computer, and always off in live. It is removed when real bookmarks load (#5). Sidebar sections appear only once their features exist (spec 1b).

Also: grey text (`--ink-3`) in light mode moved from shadcn's 55.6% to 52% lightness, because the accessibility scan found grey text on grey surfaces (the sidebar, a selected row) just under the 4.5:1 contrast small text needs.

Why: The owner asked the coordinator to set the order of work, and the coordinator chose the shell next. The sample lets the owner click through the shell on the preview while the data side is built.

---

**2026-12-14: The AI colour is a little darker in light mode.** `--ai` in light mode moved from `--amber-600` to `oklch(52% 0.13 60)`.

Why: the accessibility scan found that amber text on white (the AI's "New category" chip) was below the 4.5:1 contrast that small text needs. Dark mode is unchanged.

---

**2026-12-14: How the design system is wired (issue #45).**
- `packages/ui/src/styles/tokens.css` is now the one source of every visual value. It started as a copy of the prototype's tokens.css, with a few additions the shadcn components need (font names of the bundled fonts, a 2px and a 10px radius, two shadows, white and black).
- `globals.css` hands the tokens to Tailwind. Tailwind's own colour palette, fonts, text sizes, weights, radii and shadows are switched off, so only token-backed classes exist (`bg-red-500` does nothing).
- shadcn's class names keep shadcn's proportions but take token values: `text-sm` is 14px, `rounded-md` is 8px, `rounded-lg` is 10px.
- Tailwind's numbered spacing (`p-2`, `h-9`) stays on the plain 4px grid, so the shadcn components keep their sizes (`h-9` is the 36px control). Our own screens use the density-scaled steps (`p-space-3`), which follow the `--density` dial.
- Text on our screens uses the type roles only (`type-body`, `type-meta`, ...).
- The shadcn files are copied from the shadcn GitHub repo, because the shadcn website, where its install tool downloads from, isn't reachable from Claude's cloud sessions. The only change is the import paths, which is what the install tool does itself. The source commit is noted in `packages/ui/src/components/README.md`.
- Lint: an ESLint rule blocks raw colours and sizes in class names and inline styles, and Stylelint does the same in CSS. Both skip tokens.css and the copied shadcn files.
- Our own Shoebox components (chips, tags, the underlined tab bar, the segmented control with flex widths, the search field) come in their own follow-up pull request, so this one stays a plain base.

Why: architecture pattern 7. One file controls the look, and the copied shadcn files never need editing.

---

**2026-12-14: The owner approved the Phase 1 tool list.**
- Already in the plan: Next.js, React, TypeScript, Tailwind CSS, shadcn/ui with Radix, Lucide icons (`lucide-react`), and the fonts as Fontsource packages (bundled, so no calls to Google and they work offline).
- New: pnpm workspaces for the one repo, shadcn's small helpers (clsx, tailwind-merge, class-variance-authority, tw-animate-css), ESLint, Stylelint with `stylelint-declaration-strict-value` (blocks raw colours and sizes outside the tokens), Prettier, Vitest, and Playwright with axe-core for browser and accessibility tests.
- Left out: Storybook (the app gets its own Design system page instead) and Turborepo (not needed yet).
- TypeScript stays on version 6 for now, because the linter's TypeScript support (typescript-eslint) doesn't work with TypeScript 7 yet. ESLint stays on version 9 for the same reason (Next.js's lint rules). Move up when they support the newer versions.

Why: CLAUDE.md asks for the owner's OK before any new library. Everything on the list is free and open source.

---

**2026-12-13: Firm rules for changing things safely.** CLAUDE.md gets a "Changing things safely" section with 7 rules: stay inside module boundaries, tests (including the search golden set) guard behaviour before it changes, one change per small PR checked on the preview, database changes only through data-keeping migrations, mid-phase ideas go to the backlog as `idea` Issues (except urgent bugs or what the owner brings forward), replacements go behind a feature switch, and decisions are logged. Architecture adds pattern 13, one feature-switch helper.

Why: The owner wants to improve parts of the app (for example search) during and after the phases without breaking other parts or needing big rewrites.

---

**2026-12-13: Phone sign-in uses the 6-digit code.** The owner confirmed the recommendation in the entry below: on the phone they type the code from the sign-in email.

Why: the sign-in link would open the browser instead of the app.

---

**2026-12-13: Report a problem files GitHub Issues by itself.** Replaces the "copies diagnostic details" line in the entry below.
- Report a problem › one line › Send files a `bug` Issue in the private repo with technical details (never notes or page text).
- Errors that repeat 3 times in a day are filed automatically; repeats are merged into the open Issue.
- On the phone, shaking opens Report a problem; a Settings › Phone switch turns it off. Shake detection is tested in Phase 2.

Why: The owner wanted an easier way than copying and pasting, and asked for shake to report.

---

**2026-12-13: Security, Android and QA review answers.**
- The owner's notes go to the AI by default, with a Settings switch to stop it.
- The Vivaldi extension gets the current tab and reddit.com. Access to all sites is opt-in, only for auto-fill.
- The owner's phone is a foldable Android phone on Android 17. The cover screen uses the phone layout, and unfolded uses two panes. Folding never loses state.
- Settings › Phone checks battery use, notifications and exact alarms every time the app opens, with a Fix button.
- Big Reddit captures run on any connection (no Wi-Fi-only switch).
- "Report a problem" copies diagnostic details to paste to Claude.
- Every hard-to-understand setting gets an (i) tip.
- Recommended and written in, still to be confirmed by the owner: on the phone, sign in with the 6-digit code from the sign-in email.

Why: The owner's answers to the extra reviews on 2026-12-13.

---

**2026-12-13: Search handles English and German.** Each bookmark's language is detected, and word forms are matched in both languages. Typos are handled by trigram matching.

Why: The owner saves German pages too.

---

**2026-12-13: Gap review answers (spec and architecture v1.2).**
1. Bulky text (page text, Reddit comment trees, text read from files) lives as files in R2. The database keeps titles, notes and search data. Why: the free database holds 500 MB.
2. Imported snapshots come from Raindrop's copies first (plain downloads). Fresh snapshots run in batches that the owner starts from Settings › Background work › Snapshots. New saves are snapshotted every few hours. Why: a private repo gets about 2,000 GitHub minutes a month, and the owner wants control over big runs.
3. Supabase Cron wakes the job worker every minute. Why: Vercel's free plan runs scheduled jobs once a day.
4. Reminders and the morning item are scheduled on the phone. Server push is logged for later (Issue #47). Why: no new service for now. The owner accepted that server alerts show only in the app and desktop-set reminders can lag by up to 15 minutes.
5. Search aims for about 300 ms and runs on the server only. Offline, the phone matches titles and categories. This replaces the 100 ms target and the local search index. Why: one search path is much simpler, and the owner is fine with a little more time.
6. Phase 0 measures the share sheet's cold start. If it's over 1 second, the save sheet becomes a small native Android screen.
7. Offline conflicts: the latest change wins per field. For notes, both versions are kept and the owner picks one.
8. Imported bookmarks get grouped category suggestions in Review, not one per bookmark.
9. Files in R2 keep one copy for now. The full export includes them.
10. The logo gets a short design thread.
11. Shared "title + link" text uses the title as the title, not as the note.
12. Photos and files can be saved from Phase 2, and AI reads their text from Phase 3. Saving several shared links separately is for later (Issue #48).

Why: The owner's answers to the gap review on 2026-12-13.

---

**2026-12-13: Four spec choices for v1.1, confirmed by the owner.**
- Insights are a Should feature in Phase 6.
- The filter chips under the search box show no counts. The Filters panel still shows a count for every option.
- Categories are nested at most 3 levels deep.
- The Page tab (the live site inside the app) is a Must in Phase 1.

Why: Insights need months of use data. Chips without counts was the owner's design choice. The owner's library uses at most 3 levels. Page is where every bookmark opens.

---

**2026-12-13: Design-phase decisions added to the spec and architecture (v1.1).**
- The app is called Shoebox.
- The UI is built on shadcn/ui (Radix underneath), themed only through one tokens file. The copied component files are never edited.
- Fonts: Hanken Grotesk and Literata. The accent colour is near-black, with no brand colour.
- Empty states use our own line drawings. Charts are hand-made, with no chart library.
- The clickable prototype in `design/prototype/` is the reference for screens. `docs/design-decisions.md` holds every UI decision.
- Navigation: five phone tabs (Library, Categories, Rediscover, Review, Insights), a desktop sidebar with pinned categories, and one "+ New" button.
- The bookmark page has four tabs: Page (the default), Reader, Saved copy and Details. The desktop panel can be closed.
- The save sheet says "Saved to library" and has a Done button.
- Insights get their own interactive screen.

Why: The owner made these choices in the design threads on 2026-12-13. The spec and architecture had not caught up.

---

**2026-12-13: Open questions answered.**
- Rediscover shows 5 items a day, adjustable.
- Reminder presets: 20:00 / 09:00 / Saturday 10:00, adjustable.
- The weekly digest is a push notification.
- Sign-in is an email magic link.

Why: The owner's answers.

---

**2026-12-13: Support both self-hosted and shared (multi-user) use from one codebase.**
- Foundations in Phase 1: an owner on every row enforced by Row Level Security, keys in settings, and per-person AI keys.
- A full account export and import (Phase 3) lets people move between the two.
- Sharing features (invites, admin, a self-hosting guide and script) come in Phase 7, when the owner decides to share.
- The data model grows to 26 tables (profiles, invites).

Why: The owner may share the app with others. Data separation is cheap now and risky to retrofit.

---

**2026-12-13: Links are cleaned of known tracking parameters when saved. It uses a fixed list only; unknown parameters are kept, the link as shared is stored, and the result is checked to open the same page (if not, the original link is used).**

Why: The owner wants clean links, without ever breaking one.

---

**2026-12-13: Imports follow 10 safety rules: dry run, staging first, backup, no silent drops (counts must add up), count checks, spot checks, originals kept, undo per import, resumable, tested on real data. A new import_items table brings the data model to 24 tables.**

Why: The owner wants the import to be especially robust. It moves 9,000+ bookmarks they can't afford to lose.

---

**2026-12-13: Import LifeFeed's JSON export too (Phase 3), without duplicates. Existing links get a Save history entry instead.**

Why: The owner saved links only in LifeFeed for a few days while testing it.

---

**2026-12-13: Trash is never emptied automatically. Only the owner empties it.**

Why: The owner's choice. Nothing disappears without their action.

---

**2026-12-13: The save sheet has a category search with one-tap "+ Create" for new categories. The same picker is used everywhere.**

Why: The owner must be able to pick any category, not only the suggestions, and to create new ones easily.

---

**2026-12-13: Failed detail fetching: 3 quick retries (1 minute, 10 minutes, 1 hour), then "needs details" with daily retries for 7 days, plus Retry now, auto-fix from Vivaldi, and a Needs details filter.**

Why: sites are often down briefly, and the bookmark itself must never be lost.

---

**2026-12-13: Sharing an already-saved link opens the normal save sheet with an "Already saved" banner, replacing the "Open / Save anyway" choice.**
- Existing categories are pre-ticked, and the existing note is visible.
- New note text is appended under a dated line.
- The rules from option A apply (swipe away, Back or Save records the re-save; Cancel records nothing).

Why: consistent with option A. The owner wants to see their earlier note and when they saved before.

---

**2026-12-13: Re-saving a link keeps a Save history (date, time and device of each save), and note text from re-saves is appended under a dated line.**

Why: The owner wants to see when they saved the same link before.

---

**2026-12-13: The note editor is Tiptap, with 8 buttons: bold, italic, strikethrough, link, bullet list, numbered list, checklist and heading.**

Why: The owner wants it user-friendly and uncluttered. Notes are stored as Markdown so they stay exportable.

---

**2026-12-13: Text notes are allowed: an item with no link, using the existing note field, type "note". Must, Phase 2.**

Why: The owner wants to save plain text, not only links. No new field is needed.

---

**2026-12-13: Save sheet: Save, swipe-away and Back all save; only a Cancel (X) button skips saving.**
- Picking anything on the sheet (categories, note, reminder) counts as wanting to save, so no Save tap is needed.
- A "Saved · Undo" notice follows every save.

Why: The owner's choice (option A). A stray swipe never loses a link, and skipping a save is still one tap.

---

**2026-12-13: Parked three Later features: the Android home-screen widget, sharing a category as a public page, and Vivaldi address-bar search.**

Why: The owner's call. Not needed for now.

---

**2026-12-13: Claude runs project management.**
- Claude turns the roadmap into GitHub Issues, with one milestone per phase.
- Claude files bugs, whether it finds them or the owner reports them, and triages them. Urgent bugs (data loss or saving broken) come first.
- Claude writes the tests.
- A check-in every Monday at 10:00 local time proposes the week's plan.
- The owner approves specs, tries the previews, and merges.

Why: The owner wants Claude to do the heavy lifting while they keep control of what ships.

---

**2026-12-13: This repository is the single source of truth.**
- Only four hand-written docs: CLAUDE.md, docs/spec.md, docs/architecture.md and this log.
- The data model comes from migrations, with generated types.
- The backlog is GitHub Issues.
- A change that alters behaviour must update the spec in the same pull request.

Why: avoid stale or contradictory docs and spaghetti code. Replaces "docs/specs/phase-N.md and docs/backlog.md" from the planning doc.

---

**2026-12-13: A functional spec and an architecture map come before any code. Phase 1 starts with a thin end-to-end slice.**

Why: avoid rewrites.

---

**2026-12-13: Remind me later, with presets, is a Must. It has a Reminders filter (upcoming, overdue, done).**

Why: The owner wants to snooze items and see what they asked to be reminded about.

---

**2026-12-13: The morning notification and the weekly digest each have an on/off switch. Spaced review is parked.**

Why: optional features shouldn't nag.

---

**2026-12-13: Search, filter and sort UX targets.**
- Under 100 ms per keystroke, using a local index on the phone.
- Tap-based filters, with chips showing counts.
- Ranked by best match.
- A golden set of the owner's real searches runs in CI.

Why: search is a main reason for leaving Raindrop.

---

**2026-12-13: AI tags every bookmark automatically, under strict quality rules, tested on 100 bookmarks first.**

Why: tags help discovery, and the owner won't tag by hand.

---

**2026-12-13: Categories get Lucide icons or emoji, searchable and browsable by group. AI suggests icons for the owner to approve.**

Why: makes the right icon easy to find, and imported categories need icons.

---

**2026-12-13: One note field per bookmark. "What caught your eye?" fills its first line.**

Why: fewer fields to think about.

---

**2026-12-13: Full-featured app.**
- A 63-feature list, mapped to phases.
- A 23-table data model, designed up front.

Why: get the best of Raindrop and LifeFeed without later rework.

---

**2026-12-12: Import from Raindrop's exported CSV, with HTML as a fallback. Snapshots come across in this order:**
1. Through Raindrop's API.
2. As fresh copies.
3. From the Wayback Machine.

Why: Raindrop API access may be closed for imports.

---

**2026-12-12: Save as many Reddit comments as possible, nested, with links extracted and searchable.**

Why: the comments hold the interesting discussion and links.

---

**2026-12-12: Reddit is captured on the owner's devices (the Vivaldi extension, then the Android background job), with the server as a fallback.**

Why: Reddit closed server-side access in 2026 (anonymous .json blocked, RSS ended, no new API keys).

---

**2026-12-12: Saving never waits. The share sheet closes at once, and everything else runs in the background.**

Why: keep browsing without interruption.

---

**2026-12-12: Raindrop collections become categories. AI only suggests extra categories and never moves bookmarks.**

Why: The owner needs to keep knowing where things are saved.

---

**2026-12-12: Use the Gemini free tier for AI, with Claude Haiku as a paid fallback.**

Why: keep the budget as close to $0 as possible.

---

**2026-12-12: The Android app wraps the web app with Capacitor and is installed directly as an APK.**

Why: The owner uses Android, and this avoids store fees.

---

**2026-12-12: Single user (the owner only).**

Why: simpler and cheaper.
