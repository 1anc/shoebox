# Architecture

This file says how the code is organised and which shared patterns every feature must reuse. Most "spaghetti code" comes from each feature inventing its own way to run background work, call AI or store files. This file prevents that.

**Status: v1.2, waiting for the owner's approval.** v1 and v1.1 were approved by the owner on 2026-12-13. v1.2 adds the answers from the gap review: how background work runs within free limits, bulky text in R2, sync, security rules and data-model fixes.

## Stack

| Piece | Choice |
|---|---|
| Language | TypeScript everywhere |
| Web app and API | Next.js on Vercel (Hobby, free), server code in Frankfurt (`fra1`, set in `apps/web/vercel.json`) next to the database |
| Database, sign-in, full-text search | Supabase Postgres (Free plan) |
| Files: snapshots, images, backups | Cloudflare R2 |
| AI | Gemini Flash-Lite free tier (`gemini-3.5-flash-lite`, set by `AI_MODEL`), behind a swappable client in `packages/core/src/ai` (Claude Haiku as a planned paid fallback) |
| Background job clock | Supabase Cron checks the jobs table every minute and calls the job worker (a Vercel function, `/api/jobs/run`) only when a job is due. Vercel's free scheduled jobs run only once a day, so they aren't used for this. Free-plan support is confirmed when the job clock migration runs on staging (Issue #61). |
| Heavy background work: snapshots, link checks | GitHub Actions, in batches: new saves every few hours, imported bookmarks only when the owner presses "Run next batch". A private repo gets $12 of runner time a month (about 2,000 minutes). |
| Notifications | Scheduled on the phone itself (Capacitor local notifications; library needs the owner's OK in Phase 5). Server push is a later idea (Issue #47). |
| Phone's local copy | A local database inside the Android app (tool chosen in Phase 1, with the owner's OK). No separate search library: search runs on the server. |
| Android | Capacitor (`apps/android`): the app's own screens (start, connect, and the save sheet) are bundled, and the library is the web app opened in the same web view. A small native share screen keeps each save on the phone at once, and WorkManager sends it. The save sheet is a bundled page (`apps/android/sheet.html`) shown in a plain web view over the app the owner shared from, talking to the phone side through a small JavaScript bridge (`SaveSheet.java`); it reuses the design system's category picker. The phone keeps copies of the categories (`CategoryCache.java`) and of the saved links (`LinkCache.java`, from `/api/phone/links`) so the sheet's search and "Already saved" work offline; the sheet makes a link's key with the one URL module (`@shoebox/core`). No `send-intent` plugin: the app receives shares itself (decisions.md, 2026-12-15). The phone's Back asks the Shoebox page first (`window.shoeboxBack`, set by `use-back-closes.ts`), then goes back a Shoebox page, then leaves the app (`Back.java`). A Reddit post's comments are read by a background job (`RedditWorker.java`) in a hidden web view, with the same page-opening code as the Vivaldi extension (`@shoebox/core/enrich/reddit-open`, bundled as `reddit-capture.js`); the result is left on the page and polled, so Reddit's page gets no bridge into the app. Installed as an APK. |
| Desktop saving | Vivaldi extension (Chrome Manifest V3). It talks only to the web app, through `/api/extension/*`, with its own sign-in (decisions.md, 2026-12-15) |
| UI components | shadcn/ui (Radix underneath), with Tailwind CSS, which shadcn/ui is built on. Themed only through one tokens file. |
| Icons | Lucide, plus emoji for category icons |
| Fonts | Hanken Grotesk (the UI), Literata (page titles, headings and the Reader tab), Geist Mono (code). All free under the SIL Open Font License, and bundled with the app. |
| Charts | Hand-made from HTML and CSS, with no chart library |
| Note editor | Tiptap, with its Markdown support (marked Beta in Tiptap's docs as of Dec 2026; the community `tiptap-markdown` add-on is the fallback) |

There are two Supabase projects, **staging** and **live**. Every pull request gets a Vercel preview that uses staging, and tests never touch live data.

Free-tier limits that shape this design (checked 2026-12-13; follow the links, numbers change): [Supabase](https://supabase.com/pricing) 500 MB database, 2 active projects, paused after 1 week unused, no automatic backups; [Supabase sign-in email](https://supabase.com/docs/guides/auth/rate-limits) 2 an hour; [GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) $12 a month for private repos; [Vercel cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) once a day on Hobby; [R2](https://developers.cloudflare.com/r2/pricing/) 10 GB; [Gemini](https://ai.google.dev/gemini-api/docs/rate-limits) limits shown only in AI Studio and not guaranteed.

- Staging is pinged weekly so it doesn't pause.
- The Android app's own screens are bundled, so it starts offline; for now the library inside it needs a connection, and the phone's offline copy of the library comes later in Phase 2. Saving never needs a connection. GitHub Actions builds an APK for each release. The app reads `latest.txt` (release notes line, then the APK's name) from the GitHub release `android-<live|preview>-latest` through the plain download address (not subject to the API's limit of 60 anonymous calls an hour per address; the API is only a fallback when the file is missing or not in the expected shape). A check that heard nothing retries after 5 minutes; each check logs only its outcome (tag ShoeboxUpdates). The workflow moves that release to each new build made from main. The app offers "Update available": it downloads the APK and hands it to Android's installer (`PackageInstaller`, `Updates.java`), which asks the owner to confirm and only accepts a build signed with the same key. The workflow's `update-offered` job checks this on an emulator (`apps/android/emulator/update-offered.mjs`): an installed app must offer the next build. It builds the app with the `updateCheck` build type, which talks only to a stand-in for GitHub on the same machine, and the job has no signing key and no right to change releases.
- There are two versions of the Android app, which can be installed side by side: **Shoebox**, which talks only to live, and **Shoebox test** (`app.shoebox.preview`), which talks to a Vercel preview and the staging database. `.github/workflows/android.yml` builds the test app for a preview on request and attaches the APK to a pre-release. Live Shoebox's connect link opens only the live app (`shoebox://`), and previews' only the test app (`shoebox-test://`).

## Repository layout (planned)

```
apps/
  web/          Next.js app: screens and API routes
  android/      Capacitor app: src/ = its own screens (built by Vite into dist/),
                android/ = the native part (share screen, save queue, upload job, sign-in)
  extension/    Vivaldi extension, built with Vite into dist/ (the folder Vivaldi loads)
packages/
  core/         Shared types and the modules below
  ui/           The design system: tokens.css, the shadcn/ui components, icons and the empty-state drawings
  db/           Generated database types and query helpers
supabase/
  migrations/   SQL migrations: the final word on the data model
  tests/        Database checks (privacy rules, job queue), run in CI on a plain Postgres
jobs/           Scripts run by GitHub Actions: snapshots (a workspace package, run as TypeScript by Node), link checks, backup
tests/
  golden/       Golden-set search tests (SRCH-2)
  fixtures/     Saved real pages, such as Reddit threads, for parser tests
docs/
  decisions/        One file per decision; docs/decisions.md is made from them each night
  design-decisions/ One folder per screen, one file per UI decision; makes docs/design-decisions.md
scripts/
  decision-log.mjs  Builds those two pages and checks the files (run by decision-log.yml)
  text-only.mjs     Tells CI when a pull request changes only text
design/
  prototype/    The clickable prototype: a reference for screens, never shipped
phase0/         Throwaway Phase 0 tests (Issue #2), deleted once Phase 0 is reported:
  android-test/ Test APK: two share targets, Reddit capture job, reminders, background check-ins
  cloud-test/   Reddit snapshot test (RED-5) and the Page-tab site check, run by GitHub Actions
```

## Modules

Each module has one job, and other modules use it only through its exported functions. Modules don't reach into each other's tables directly.

| Module | Job | Owns tables |
|---|---|---|
| `capture` | Receive a save from any client and write the bookmark at once | `bookmarks` (create), `sites`, `devices` |
| `enrich` | Fetch details, page text and Reddit data in the background; keeping a Reddit capture also completes a bookmark still waiting for its details (`fillFromCapturedPost`) | `page_content`, `media_files`, `reddit_posts`, `reddit_comments`, `mentioned_links` |
| `organize` | Categories, tags, icons, AI suggestions and approvals | `categories`, `bookmark_categories`, `tags`, `bookmark_tags`, `ai_suggestions` |
| `search` | The query parser, ranking and snippets, filters and sort, all on the server. Filters and sort go through `packages/core/src/search/filters.ts` (the page address) and the SQL functions `filter_bookmarks` and `filter_counts` | `saved_searches`, `search_docs`, the search index columns |
| `archive` | Snapshots, link health and duplicates | `snapshots` |
| `rediscover` | The daily feed and reminders, and the record of opens and repeat saves. Other code records and reads activity only through `apps/web/lib/rediscover/activity.ts` (`recordOpen`, `recordRepeatSave`, `loadRepeatSaves`) | `rediscover_log`, `reminders`, `activity_events` |
| `notify` | Phone-scheduled notifications and the digest | — |
| `import` | Raindrop CSV and HTML import, LifeFeed JSON import. Rules in `packages/core/src/import/`, screen in `apps/web/app/import/` | `imports`, `import_items` |
| `backup` | Nightly export and restore (`jobs/backup/`, run by GitHub Actions). The one admin-level reader of every owner's rows, outside the app (pattern 10) | — |
| `settings` | Preferences | `settings` |
| `accounts` | Sign-in, profiles, invites, account export and import | `profiles`, `invites` |
| `insights` | Read-only queries behind the Insights screen (spec 7.5) | — |

## Shared patterns (use these, never a second version)

1. **One job queue.** All slow work is a row in `jobs`: type, payload, status, attempts and run_after. Workers claim jobs, retry with backoff (for detail fetching: about 1 minute, 10 minutes and 1 hour, then once a day for 7 days), and record `last_error`.
   - The Android app has its own WorkManager queue for phone-side work, such as Reddit fetches and uploading offline saves. It hands results to the same server endpoints.
   - Every job type is listed in one file with the runner it uses: the minute worker (short jobs that fit in one Vercel function call: details, AI, Raindrop copy downloads) or the GitHub Actions batch (headless browser: snapshots, link checks).
   - Snapshots don't use the `jobs` table either: each `snapshots` row is its own to-do item (status, tries, retry time), claimed by the GitHub Actions batch through `claim_snapshots` and recorded through `packages/core/src/archive.ts` (decisions.md, 2026-12-15).
   - Backups don't use the job queue: they are a scheduled GitHub Actions workflow (`backup.yml`, running `jobs/backup/`), described in `docs/backup.md`.
   - A new job calls the worker straight away. Supabase Cron also checks the `jobs` table every minute, inside the database, and calls the worker only when a job is due (a retry, a scheduled run). Most minutes nothing is due, so nothing is called.
     - The clock is `public.job_clock_tick()` (migration `…_job_clock.sql`), calling through `pg_net`. The worker's address, its secret and Vercel's preview bypass code are kept in Supabase Vault, never in code or in Vercel settings.
     - The secret is made at random by the migration, once per database. The app checks it through `job_worker_secret_matches()` with the admin key, so nobody copies it around.
     - The live app writes its own address the first time its worker runs (`apps/web/lib/jobs/clock.ts`). Staging has no fixed app address: the preview check points staging's clock at a Vercel preview when it is given one, and switches the clock off when that run ends, and whenever it runs the app on GitHub's machine with staging.
     - A job left "running" for 5 minutes (a cut-off function) is claimed again.
   - The worker claims a few due jobs (`FOR UPDATE SKIP LOCKED`), runs them, and stops before the function's time limit.
   - Failed jobs and other errors are written to `error_log` and shown in Settings › Background work. No outside error service.
   - Problem reports and errors that repeat (3 times in a day) become GitHub Issues through one `reportProblem` helper, using a GitHub access key stored as a server secret (`GITHUB_ISSUES_TOKEN`, limited to Issues on the one repo). An error's fingerprint (area + message) is kept on `error_log`, so a repeat adds to the open Issue instead of filing a new one.
   - The AI client keeps a daily budget. Big runs (the import) are spread over days and pause instead of failing.
2. **One AI client** (`@shoebox/core/ai`, in `packages/core/src/ai`). Every AI call goes through `runAi(task, input, …)`. A task (`AiTask`) is fixed instructions, a prompt, the JSON shape of the answer and a check of the answer; tasks live in the module that owns them (for example `organize`). The client:
   - takes a task name and an input
   - returns typed output
   - handles rate limits and retries
   - logs the model used
   - switches between providers with one setting (`AI_PROVIDER`; only Gemini so far) and the model with `AI_MODEL`
   - takes one call from a daily budget (`AiBudget`) before each call, and returns `AiError` with a retry time when the budget or a long rate limit stops it, so the job queue tries again later
   - has a stand-in provider (`STAND_IN_AI`): each task's fixed `standIn` answer, with no network call. The worker uses it only for the preview check's test account (marked `app_metadata.ai = "stand-in"`, see `apps/web/lib/jobs/stand-in-ai.ts`) and never on live, so test runs don't use up the real AI's daily allowance. One preview-check step switches the mark off to check the real AI, only on a Vercel preview (the only place with the AI key).
3. **One file-storage helper** (`packages/core/storage`). Every R2 read and write goes through it, and the keys follow one naming scheme: `storageKey(owner, area, bookmark, name)` gives `<owner>/<area>/<bookmark>/<name>`. Each environment has its own bucket (`R2_FILES_BUCKET`: `shoebox-files-staging` or `shoebox-files-live`) and its own key (`R2_FILES_ACCESS_KEY_ID`, `R2_FILES_SECRET_ACCESS_KEY`), separate from the backup key. Requests are signed by the small `aws4fetch` library (the owner approved it on 2026-12-15).
4. **Generated database types.** The types are generated from the database (`supabase gen types typescript`) and are never hand-written. CI fails if they are out of date.
5. **One URL module**, used for link cleaning, duplicates, imports and links mentioned alike. Its list of tracking parameters lives in one place.
6. **Errors** are typed results shown to the owner in plain English, never silent failures.
7. **One design system** (`packages/ui`). Every colour, size, spacing, text style, icon size, chart colour and drawing comes from `tokens.css`, which starts as a copy of `design/prototype/tokens.css`. No one-off styling. The copied shadcn/ui component files are never edited: they are themed through the tokens. The web app, the Android app and the Vivaldi extension popup all use it.
   - Apps import `@shoebox/ui/globals.css`, which loads Tailwind, the bundled fonts and `tokens.css`, and maps the tokens to Tailwind class names.
   - Components: `@shoebox/ui/components/<name>` (shadcn), `@shoebox/ui/icon` (the five icon sizes), `@shoebox/ui/empty-state` (the five drawings).
   - Shoebox's own components, built from tokens and Radix: `@shoebox/ui/shoebox/<name>` (chip, tag, category-label, underline-tabs, segmented-control, search-field, danger-button, category-picker, icon-picker, undo-notice, suggestion-chip). Screens use these rather than restyling shadcn ones, so a look the owner decided is set in one place. Red buttons always go through `DangerButton` (outlined with red text; solid red only with `final`, for the last "can't be undone" step); a lint rule blocks shadcn's `variant="destructive"` on a plain `Button`. Red buttons sit apart from positive ones (red on the left); a confirm dialog's footer is `DangerDialogFooter` from the same file (Cancel at the left edge, red at the right edge). The category picker is the one picker for the web app, the Vivaldi popup and the phone's save sheet; it takes the categories and a create function as props, and uses the tree and search rules from `@shoebox/core/organize`. In the web app its suggestions come from the database's `category_guesses()`, which scores the categories for one page, through `use-category-guesses.ts` (asked before the picker opens) and `offerCategories` from the same core module. They are read with a plain request (`/api/category-guesses/<bookmark>`), because Next.js sends server actions one at a time and a guess must never hold up a save. Category icons go through `@shoebox/ui/shoebox/icon-search` (`iconByName`, `findIcons`), backed by the generated `icon-catalog.ts` (regenerate with `packages/ui/scripts/icon-catalog.mjs`, never edit by hand).
   - Lint rules (ESLint and Stylelint) block raw colours and sizes outside `tokens.css`.
   - The web app's `/design` page shows every token and component, and gets an accessibility scan in CI.
8. **Bulky text lives in R2, not the database.** The free database holds 500 MB. Full page text, cleaned page HTML, the Reddit comment tree and text read from photos and PDFs are stored as files in R2. The database keeps only what lists and search need: titles, notes, short snippets and one search entry per source in `search_docs`. Search finds the bookmark in the database; Reader loads the file to show it and jump to the matching comment.
9. **One sync pattern.** Every table the phone copies has `updated_at`, and deletes are soft (`deleted_at`), so a device asks for "everything changed since X". Ids are made on the device (UUID v7). Conflicts: the latest change wins per field, except the note: when both devices changed it, the sync keeps both texts in `note`, oldest first, each under a short "device · time" stamp line (spec section 1). Nothing is held aside for the owner to pick.
10. **Background workers and privacy.** Workers use the admin database key, which skips Row Level Security. So workers never query tables directly: they go through one helper (`packages/db/asOwner`) that adds the owner to every query. A database function that does a worker's job in one step (such as `import_raindrop_batch`) takes the owner as an argument, refuses rows of anyone else, is callable only with the admin key, and is called only through `asOwner(...).rpc`, which always passes the helper's owner. A test proves it can't read another owner's rows (`MU-1`). The one other use of the admin key is making the Vivaldi extension's and the Android app's own sign-ins (`apps/web/lib/extension/session.ts`, `apps/web/lib/phone/session.ts`): a one-time sign-in token for the signed-in person's own email. It reads no tables. A Reddit capture sent by the extension or the phone (`/api/extension/reddit`, `/api/phone/reddit`) is kept through `asOwner` for the signed-in person, after their own sign-in has shown the bookmark is theirs, because the Reddit tables and the comment file are written only by the server. A post's pictures (`/api/extension/reddit-image`) are kept the same way. Previews' quick sign-in (`apps/web/lib/preview/quick-sign-in.ts`, Issue #119) makes the same token for the preview email, on Vercel previews only, so only with the staging key.
11. **Untrusted content stays boxed in.** Saved copies are served from a separate web address (R2's own, through a short-lived link from `/copy/<bookmark>`), with scripts removed, a no-scripts Content-Security-Policy inside the file (R2 can't send custom headers), and a sandboxed frame without scripts in the Saved copy tab. Reader text is never shown as HTML: the page is turned into plain Reader blocks (`packages/core/src/enrich/reader-doc.ts`), checked again when loaded, and drawn by the app's own components. Markdown notes are cleaned before display. The Page tab's frame is sandboxed. The server's link fetcher refuses private and local network addresses, also after each redirect, and stops at about 20 seconds or 10 MB.
12. **Security basics, checked in CI where possible.**
   - The job worker runs only when the call carries a secret known to Supabase Cron and the app. The database makes it and keeps it in Supabase Vault (pattern 1).
   - A CI test fails if any table lacks Row Level Security.
   - R2 is private. The app hands out links that expire after a few minutes. Pictures and files are served from the same separate address as snapshots, with their type checked, and SVG covers are converted to plain images.
   - AI has no tools and returns only a fixed format. Tags and suggestions are checked before they are stored.
   - Backups are encrypted with a passphrase from GitHub's secrets (`BACKUP_PASSPHRASE`, GnuPG AES-256), and the owner keeps a copy in their password manager. The R2 key used for backups can reach only the backup bucket.
   - The Android signing key lives in GitHub's encrypted secrets, with a second copy in the owner's password manager. Losing it would block updates.
   - On the phone the session is kept in Android's secure storage.
   - Logs keep links and error messages, never note text or page content.
13. **One feature-switch helper** (`packages/core/flags`). Every switch is listed in one file with its name, what it changes, its default and the Issue it belongs to. Code checks a switch only through this helper. Switches are off by default in live and can be turned on in staging and previews. Where switches are stored per owner is chosen in Phase 1. The helper lives in `packages/core/src/flags.ts`; for now a switch depends only on where the app runs (live, preview or a developer's computer). A switch is removed, with the old code, once the owner keeps the new version (CLAUDE.md, "Changing things safely").

14. **Every action feels instant** (`apps/web/app/library/instant.tsx`, spec 1). When the owner does something (star, Archive, Move to Trash, Undo, rename, add a tag and so on), the screen shows the result at once, and the server confirms in the background. If the server refuses, the screen goes back by itself and the Undo notice says what went wrong in plain English. Every screen does this through one helper, `useInstant(where, serverState, loadedAt, apply)`: `where` names what is shown (`bookmarks`, and the list it is in, so a change made in one list also shows in another), `apply` works out what the screen shows with one change on top of what the server last sent (for the bookmark list, `applyBookmarkChange` in `bookmark-changes.ts`), and `act({ change, run, text, undo })` applies the change, sends the change (`run`, always through `send`, see below), shows the notice at once and makes Undo instant too. Once it is saved the page loads the real data, and the guess goes when data arrives that was loaded after the change was made (`loadedAt` and the answer both carry the server's clock). It isn't React's `useOptimistic`, which holds up moving to another screen while a change is under way. Never wait for the server before changing the screen, and never write a second way of doing this.
    - Delete forever and Empty Trash also change the screen at once, but the server deletes only once their Undo notice has gone without Undo (the notice's `commit`), because those can't be taken back.
    - Honest exceptions, which wait for the server's answer and show a "working…" state instead: signing in, connecting the phone or the extension, imports, and anything whose result only the server knows, such as AI suggestions, search results and Reader text.
    - While a change is still on its way to the server, closing or reloading the page asks "Leave page?" first (the browser's own question), so a change shown on screen is never lost. The outbox below does this itself, and so does the Undo notice for Undo and for changes it sends once it has gone (Delete forever, Empty Trash), through `whileSaving` in `app/library/saving.ts`. Otherwise a reload during such a change loads the page from before it, and the frame keeps that stale data (such as the Trash count) while you move around the app (Issue 113).
    - **Every change goes through the outbox** (`send` in `apps/web/app/library/outbox-browser.ts`; the rules are in `outbox.ts`), never by calling a server action from the screen: `send("Archive “Rye loaf”", "setArchived", id, true)`. The words are shown if it can't be saved. To add a change, write its server action and list it in `change-list.ts`, with what it is about. `send` always answers: an `ok: false` with an empty `error` means the owner is already being asked about it, so put the screen back and say nothing.
        - Two small things go around it, because nothing the owner made is lost with them: counting an open (`bookmarkOpened`) and Retry now (`retryDetails`).
        - **An Undo is sent at once**, like any change, and never waits in memory for the first answer: closing the app would lose it. `act` tells the outbox which change it undoes. An Undo that needs the first answer (which bookmarks got the tag) gets that change's id, and the server reads the answer in `sent_changes` (`undoTagMany`).
        - An answer can come after its screen was closed. Say what went wrong with `useTell` (`undo.tsx`), and keep what a screen remembers in `useAhead` or `useStays`, not in `useState`.
        - The outbox sends changes to `POST /api/changes`, a plain address, because Next.js runs server actions in one line that a hanging request blocks and can't give up on. A try takes at most 10 seconds and is then sent again with the same id. Changes to different things go side by side; one waits only for an earlier change to the same bookmark, tag or category, or for an earlier change to the category tree (`sameThing` in `outbox.ts`). After 2 minutes, or for a change left by a closed page, it asks `POST /api/changes/settle` instead, which says what became of the change or calls it off for good.
        - The server (`apps/web/lib/changes`) writes each id in `sent_changes` before making the change, so it is made at most once, and never after a newer one to the same thing. For two changes from one browser that browser's own clock tells which is newer. `change-list.ts` says what each change is about; one about several things is made for the ones that weren't changed again since (`without`). A change made by one person is never made while another is signed in.
        - Unsettled changes are kept in IndexedDB per page and per person. A page holds a Web Lock while it lives, so the next page can tell which lists were left behind.
        - Reading (lists, details, counts) still uses server components and actions.
    - Browser tests prove it, with the shared helpers in `apps/web/e2e/support/instant.ts`: `slowServer(page)` makes the test server take 3 seconds per change (`shoebox-slow` cookie; `{ fail: true }` makes it refuse, `shoebox-fail`), and `AT_ONCE` fails a check if the screen hasn't changed within 0.5 seconds. Every action's test checks the change itself, its Undo notice, and Undo putting things back (see `e2e/instant-actions.spec.ts`).

## Data model

The full model is designed now, including tables for Later features, so nothing has to be restructured later. Tables that a phase doesn't need yet stay empty.

`supabase/migrations/` is the source of truth for every table that exists. The first migration (the thin saving slice, Issue #5) creates `bookmarks` and `jobs` with only the columns the slice needs. The categories migration (Issue #9) adds `categories`, `bookmark_categories` and the `inbox_bookmarks` view, without the layout, sort and Raindrop columns yet. The activity migration (Issue #16) adds `activity_events`, `bookmarks.last_opened_at` and `open_count`, and the `record_open` function, which counts an open in one call. The filters migration (Issue #13) adds `categories.sort_order`, and a later one lets the filters work inside Favorites and Archive. The Raindrop import migration (Issue #23) adds `imports`, `import_items`, the `import_batch` job type, and `raindrop_id` and `import_id` on bookmarks (plus `import_id` on categories and their links, for Undo). The AI suggestions migration (Issue #26) adds `ai_suggestions` (an existing category in `target_category_id`, or a "+ new" one as `proposed_name` and `proposed_parent_id`; tags and icons use `value`), the `approve_category_suggestion` function and `ai_usage`. The AI tags migration adds the `suggest_tags` job type and `bookmark_tags.model` (which model chose an AI tag); AI tags are written straight to `bookmark_tags` with `added_by = ai`, not to `ai_suggestions`, because they apply without asking. The rest of this section is still the plan: each table and column moves into a migration when its feature is built, and where the two differ the migrations win.

Migrations reach the real databases only through GitHub Actions (`.github/workflows/database.yml`): a pull request that changes `supabase/` updates staging, and merging to main updates live. Nobody changes either database by hand.

**Rules**
- Multi-user ready: every table of user data has `owner_id`, and Row Level Security policies restrict every row to its owner. Shared tables (none yet) must be justified in decisions.md.
- Every table has `id`, `created_at` and `updated_at`.
- Bookmarks keep their original Raindrop save date in `saved_at`.
- Soft delete: every table the phone copies has `deleted_at` (see pattern 9). Reddit comments removed upstream are kept and marked inside the comments file.
- All times are stored in UTC. Reminder times are worked out in the owner's time zone (`profiles.time_zone`).
- Category and tag links store `added_by` (user, import or ai), so AI can never quietly reorganise the library.
- Fixed lists (types, statuses) are enforced with database enums or check constraints.
- All changes are migration files.
- A database function whose best plan depends on its argument (one import among many, one owner's rows) is PL/pgSQL with `set plan_cache_mode = force_custom_plan`, so it is planned for the value asked for. A plain SQL function is planned once for any value and can read a whole table (Issue #117).

| Table | Key fields |
|---|---|
| bookmarks | url (cleaned; empty for text notes), original_url (exactly as shared), normalized_url, title, description, note (Markdown), type, site_name, site_id, cover (a resized copy stored in R2), client_save_id (made on the device, so a repeated save is recognised), is_favorite, status (active, archived; Inbox = no category link), read_state, saved_via (android, extension, web, import), saved_at, last_opened_at, open_count, last_surfaced_at, snoozed_until, link_health, last_checked_at, processing_state, deleted_at, raindrop_id, search vector |
| categories | name, parent_id (at most 3 levels), icon (Lucide name or emoji), color, pinned, position, layout, sort_order, origin (imported, user, ai), raindrop_collection_id, deleted_at (no Inbox flag: the Inbox is computed) |
| bookmark_categories | bookmark_id, category_id, position (for manual order inside a category), added_by, added_at, deleted_at |
| tags | name, kind (format, purpose, place, product, topic), aliases |
| bookmark_tags | bookmark_id, tag_id, added_by, confidence, removed_at |
| ai_suggestions | bookmark_id or category_id, kind (category, tag, icon), target id or proposed value, confidence, model, status (pending, approved, rejected), decided_at |
| ai_usage | day (UTC), calls: the AI daily budget, counted per owner (architecture pattern 1) |
| saved_searches | name, query, filters, pinned, position |
| page_content | bookmark_id, reader_key (the Reader document, JSON blocks) and text_key (plain text) as files in R2, snippet, word_count, language, summary, key_points, extracted_at. A row with no reader_key means the page was read and has no article |
| search_docs | bookmark_id, source (page, comments, file_text), search vector, storage_key of the full text |
| sites | domain, name, favicon_key, can_frame (whether the site can be shown inside the Page tab), checked_at |
| error_log | job_id or area, message, detail, fingerprint, github_issue, at, resolved_at |
| snapshots | bookmark_id, kind (page, raindrop, wayback, extension), storage_key, size, checksum, status (waiting, running, done, failed), attempts, run_after, error, captured_at |
| media_files | bookmark_id, kind (`reddit-image` so far), storage_key, original_url (without its query), position, mime_type, width, height, size. One per picture per bookmark. Written only by the server, through `asOwner` (`storeRedditImage`) |
| highlights | bookmark_id, snapshot_id, text, prefix, suffix, color, note |
| embeddings | bookmark_id, chunk_number, chunk_text, vector, model |
| reddit_posts | bookmark_id, reddit_id, subreddit, author, title, body, post_type, linked_url, score, comment_count, flair, nsfw, posted_at, comments_key (the comment tree as a file in R2: id, parent, depth, author, body, score, time, edited, removed_upstream), comments_saved, captured_by (extension, phone, server), captured_at, next_recapture_at. One per bookmark. Written only by the server, through `asOwner` |
| mentioned_links | bookmark_id, comment_reddit_id, url, normalized_url, link_text, saved_bookmark_id |
| activity_events | bookmark_id, event (saved, opened, opened_copy, shared), device (the `saved_via` list: android, extension, web, import), at, client_save_id (for a repeat save, so a save sent twice is kept once). The first save is the bookmark itself (`saved_at`, `saved_via`); only repeat saves are `saved` events, and together they make up the Save history. Events are never changed or removed by people; they go when their bookmark is finally deleted. |
| rediscover_log | bookmark_id, pool (random, forgotten, on_this_day), shown_at, action (opened, kept, archived, recategorized, snoozed, skipped), acted_at |
| reminders | bookmark_id, remind_at, preset, channel, sent_at, done_at, snooze_count |
| jobs | type, bookmark_id, payload, status, attempts, run_after, last_error |
| imports | source (raindrop_csv, raindrop_html, lifefeed_json), file, counts, status, started_at, finished_at |
| import_items | import_id, row_number, raw_row, outcome (imported, merged, skipped), reason, bookmark_id (supports the dry run, the reconciliation count, the spot checks and undo) |
| profiles | user id (from Supabase Auth), display name, role (owner, member), time_zone, ai_provider, ai_key (encrypted with Supabase Vault), usage limits |
| invites | email, invited_by, token, expires_at, accepted_at (Phase 7) |
| settings | owner_id, key, value |
| sent_changes | id (made by the app), status (running, done, unsure, called_off), field, subjects, made_at, source, source_at, result: each change the web app sent, so it is made at most once (pattern 14). Not in backups |
| devices | platform, name, last_seen_at, push_token (for later, Issue #47) |
| watchers | url, check_every, last_hash (Later) |

That is 29 tables in all. Every table of user data, link tables included, has `owner_id`.

## Quality gates (CI on every pull request)

- Type check, linter and unit tests.
- Parser tests against saved real Reddit pages and a Raindrop CSV sample.
- Golden-set search tests (`SRCH-2`).
- Generated database types are up to date.
- Decision files are named right, and no pull request edits the pages made from them (`scripts/decision-log.mjs`).
- Browser tests for the web app and the extension, with an automatic accessibility scan. Skipped when a pull request changes only text: `.md` files in `docs/`, and `CLAUDE.md` (`scripts/text-only.mjs`). Any other file, or any doubt, runs them. Nothing the browser tests cover may read those files; if something starts to, take that file out of the script's list.
- Database tests for the privacy rules (`MU-1`) and the worker helper.
- A speed check of the library list and search against a database with about 9,000 made-up bookmarks (the preview check). They belong to their own test account; on staging they stay between runs, so each run doesn't make and delete them again.
- The preview check, started by hand: real-browser tests of the built app with a temporary Supabase database made for that run, or with staging as the last check of changes to the database, sign-in, file storage, or how lists, search or filters are read.
- PR checks stay under about 3 minutes, to save GitHub minutes. The Android APK is built only for releases, and each release gets a short manual checklist on the owner's phone.
- Dependabot security alerts are on.
- Awkward cases have tests: the app killed mid-save, the signal dropping mid-upload, the same link shared twice within a second, very long text, emoji and umlauts, redirect chains, paywalls, dead sites, sites refusing the Page tab, oversized files, an expired sign-in email, a device signed out while offline, restoring a bookmark whose category was deleted, and the AI limit running out mid-import.
- Android release checklist (about 10 minutes on the owner's foldable phone): install over the old version, still signed in, save from Chrome, YouTube and Reddit, save offline, fold and unfold during a save, open a reminder, check Settings › Phone and Background work.
- Every migration is first run on staging loaded with last night's live backup.
- Merging is blocked if any check fails.
