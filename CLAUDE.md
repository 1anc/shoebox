# Bookmarking app: rules for Claude Code

This is Shoebox, a bookmarking app. It starts with one person, the owner, and is built so it can later be self-hosted or shared (spec section 10). It has three parts:

- An Android app: the web app wrapped with Capacitor.
- A web app: Next.js on Vercel.
- A Vivaldi extension.

The owner is a first-time builder, so explain things in plain English. When something is unclear, ask the owner instead of assuming.

## Read first

- `docs/spec.md` describes what the app does. Build exactly what it says.
- `docs/architecture.md` describes where code goes and which shared patterns to reuse.
- `docs/decisions.md` records why things are the way they are.
- `docs/design-decisions.md` lists every UI and UX decision the owner has made. Read it before any UI work, and add every new decision the owner makes in the same change, as a new file (see "Decision files" below).
- `docs/lessons/` holds things our checks missed before, one short file each. Run `cat docs/lessons/*.md` before you build or review anything.

## Product rules (never break these)

1. Saving never makes the owner wait. The share sheet and the extension confirm the save in under 1 second. All slow work runs in background jobs.
2. Never move a bookmark out of a category, or remove one, unless the owner does it. AI may only suggest categories, and the owner approves them. AI tags are the one exception: they are added automatically, under the rules in the spec.
3. Nothing is hard-deleted without the owner's action. Deleted bookmarks go to Trash first.
4. The owner's data must stay exportable. Nightly backups must keep working.
5. Every row of user data has an owner, and the database enforces that users only see their own rows. Never write a query or table that bypasses this. Background workers, which use the admin key, go only through the owner-scoped helper (architecture pattern 10).
6. Every action feels instant. The screen shows the result at once, the server confirms in the background, and a failure puts the screen back with a plain-English message. Use the one shared helper (architecture pattern 14); only the exceptions listed there may wait for the server.

## How work is done

- Work only on what the current GitHub Issue and the matching spec section describe. Put new ideas in a new GitHub Issue labelled `idea`, never in the current change.
- Give each change its own thread (one Claude session), branch, Issue and pull request. When a second change comes up, file an Issue for it and finish the first. If the owner wants it now, it gets its own thread. Keep changes small, ideally under about 400 changed lines.
- Spec in the same PR: if a change alters behaviour, update `docs/spec.md` in the same pull request. If code and spec disagree, stop and ask the owner which one is right.
- If a change alters structure or shared patterns, update `docs/architecture.md` in the same pull request.
- Record big choices as a new file in `docs/decisions/`, and never edit old entries (see "Decision files" below).
- Every database change is a new migration file in `supabase/migrations/`. Never edit the live database by hand, and never edit a migration that has already been merged.
- Reuse the shared modules: the job queue, the AI client, file storage, the generated database types, and the design system (`packages/ui`). Never write a second way of doing these.
- Every spec acceptance check gets an automated test where possible. Every bug fix starts with a test that fails before the fix.
- Before saying work is done, run the tests, the type check and the linter, and make sure they pass.
- Ask the owner before adding a new library, service or paid plan.
- No secrets in code. Use environment variables, and keep `.env.example` up to date.
- Never merge a pull request yourself. The owner merges after trying the preview.

## From request to hand-over (every thread)

Reviewers only review and report: they change nothing and start no reviewers of their own. A fix to a few words that keeps their meaning skips steps 1 and 4 and needs one screenshot.

**1. Agree what "done" means before building.** Anything the owner will see on screen starts with a clickable mock-up (an artifact with made-up data, at phone and computer sizes) and a short list of what it must do. Build only once the owner says yes to both. Save the list in the Issue: it is what gets tested and reviewed. A fix that restores what the spec, a design decision or an agreed mock-up says needs no new mock-up. For everything else, including a change only to which results appear or their order, write the list in the Issue and carry on.

**2. Use it the way the owner would.** Passing tests is not enough. Before asking the owner to try a screen, go through real tasks on a local copy and attach screenshots:

- Do two or three things in a row (stack filters, search and then sort), and act while the screen is still loading or saving.
- Undo, press Back, reload, and open the page from a link, signed out too.
- See the empty, no-results and error states, and a big library: a list that scrolls, over 100 nested categories, long names.
- Look at every state at 360, 840, 960 and 1440 px wide, in light and dark. Nothing may overlap or be cut off.
- Look at the whole screen: nothing is offered twice, new parts match similar ones, every action you'd expect is there, and the owner keeps their place and selection after an action.

**3. Read the real results.** For anything that suggests, ranks, searches or guesses, read the results one by one, as the owner would. A good average is not enough. Test the hard cases separately, such as a site never saved from before, and tell the owner the weakest number too. This repository is public: never put the owner's real bookmarks or searches in it, or in an Issue, pull request or screenshot attached there.

**4. Have others check it.** Fresh reviewers (subagents that didn't build it) check every change before hand-over: always a tech lead and QA, a designer for anything on screen, a security reviewer for data, sign-in, keys or app updates, and an AI and search reviewer for step 3. Give them the owner's request, the "done" list, the work and `docs/lessons/`, not your own conclusions.

**5. Fix and hand over.** Fix what is clearly wrong, give the owner the judgement calls to pick from (as a clickable mock-up of the options when it's about the screen), and say in a line or two what the reviewers found.

**When the owner reports something we should have caught,** find out why our checks missed it and add a test that would have caught it, in the same pull request as the fix. If a test can't fully cover it yet, add a lesson too (`docs/lessons/README.md`). If another thread has the fix, pass this on to it. If the fix is already merged, this gets its own Issue and pull request.

## Changing things safely (firm rules)

These rules let Shoebox be improved one piece at a time, during the phases and after, without breaking other parts or needing rewrites.

1. **Stay inside module boundaries.** Each module in `docs/architecture.md` (for example `capture`, `enrich`, `organize`, `search`, and the AI client) is changed only through its own folder. Other code uses a module only through its exported functions, never its tables or internal files. An improvement to one module (say, better search ranking) must not need changes in other modules. If it does, the module's interface is changing: say so in the PR and update `docs/architecture.md`.
2. **Tests guard behaviour before it changes.** Before changing how something behaves, make sure tests cover what it does today, and add them if not. Search changes must pass the golden set (`SRCH-2`, the owner's real searches): a change that makes any of them worse is not merged. When the owner reports a search that gives a bad result, it is added to the golden set.
3. **One change per small pull request, checked by the owner.** Each PR does one thing (see "How work is done"), so a bad change is easy to spot and easy to undo. The owner tries the Vercel preview before they merge. Never mix a refactor with a behaviour change in the same PR.
4. **Database changes only through migrations.** Change the structure step by step with new migration files, never by hand and never by editing a merged migration. Changes must keep existing data: add the new shape, move the data, then remove the old shape in a later PR once nothing uses it. Every migration runs on staging with last night's live backup first.
5. **Ideas go to the backlog during a phase.** A gap or improvement noticed mid-phase becomes a GitHub Issue labelled `idea` straight away, linked to its spec section. It is built after the current phase, as its own Issue and PR, with its spec change first. The only exceptions are urgent bugs (`sev:urgent`) and ideas the owner explicitly asks to bring forward.
6. **Big changes go behind a feature switch.** A replacement for something that already works (for example a new search ranking) is built behind a switch, off by default in live, so the old and new versions run side by side until the owner is happy. Switches go through the one feature-switch helper (architecture pattern 13). Once the owner keeps the new version, the switch and the old code are removed in a follow-up PR.
7. **Log why.** Every decision about how something works goes in the decision log (a new file in `docs/decisions/`), so a later change knows the reason before undoing it. Read the relevant entries before changing a module.

## Design rules (app-wide)

- Rarely used actions and destructive ones go in a ⋯ menu, never as big buttons up front when there are other actions to offer. Only the actions used most get buttons. Check every option against these rules and `docs/design-decisions/010-general-look-and-feel/` before showing it to the owner.
- Anything that deletes or removes (Move to Trash, Delete forever, Empty Trash, Undo an import) uses `DangerButton` and sits apart from positive buttons: red on the left, Open and Done on the right. A confirm dialog uses `DangerDialogFooter`: Cancel at the left edge, the red button at the right edge. In menus the red item goes last, after a dividing line. Details: `docs/design-decisions/010-general-look-and-feel/`.

## Decision files

Each decision is its own small file, so pull requests never clash over a shared log.

- A technical decision: a new file `docs/decisions/YYYY-MM-DD-HHMM-short-name.md` (today's date and the current UTC time), starting with `**YYYY-MM-DD: The decision.**`, then why. Details: `docs/decisions/README.md`.
- A UI or UX decision: a new file with one dated bullet in the screen's folder, `docs/design-decisions/<NNN-screen>/YYYY-MM-DD-HHMM-short-name.md`. Details: `docs/design-decisions/README.md`.
- Never edit `docs/decisions.md` or `docs/design-decisions.md` in a pull request. They are made from the files every night by `scripts/decision-log.mjs` (the "Decision log" workflow), and CI fails a pull request that changes them. Decisions merged since last night are only in the folders.

## Bugs and issues

- File every bug found (by tests, review or the owner) as a GitHub Issue labelled `bug`, with:
  - steps to reproduce
  - expected and actual behaviour
  - a severity: `sev:urgent` means data loss or saving broken; otherwise `sev:normal` or `sev:minor`
- Link each Issue to the matching spec section.
- Urgent bugs go before all other work.

## Commands

Run these from the repository root. You need Node 22 or newer and pnpm (`corepack enable` installs it).

- `pnpm install`: install the libraries.
- `pnpm dev`: start the web app at http://localhost:3000.
- `pnpm check`: formatting, linter, type check and tests. Run this before saying work is done. CI runs the same steps plus a build.
- `pnpm format`: fix formatting.
- `pnpm build`: build every app.
- `pnpm --filter web test:e2e`: browser tests with the accessibility scan (after `pnpm build`).
- `pnpm --filter extension test:e2e`: the Vivaldi extension's browser tests, against a stand-in Shoebox (after `pnpm build`). The built extension is in `apps/extension/dist`.
- `supabase/tests/run.sh`: runs every migration on an empty Postgres, then the database privacy checks. It needs a Postgres server; set `PGHOST`, `PGPORT` and `PGUSER` to reach it. CI runs it on every pull request.
- `node --test supabase/tests/*.test.mjs`: checks that the sign-in settings sent to Supabase match `supabase/config.jsonc`, and runs the public search golden set (`tests/golden/`, `SRCH-2`) when Postgres is reachable.
- Preview check (`.github/workflows/preview-check.yml`, started from the Actions tab, address left empty): builds and runs the branch's app on GitHub's machine and signs in as a test user in a temporary Supabase database made for that run from the branch's migrations, saves links and a note, and attaches screenshots to a `preview-check-N` pre-release. Start it on the pull request's branch: its result then shows in the pull request's checks list as the "Preview check" check (waiting to start, running, passed, failed or cancelled), which also wakes threads watching the pull request. Runs with a temporary database happen side by side, so start one whenever you need it. While building, set `only` to the checks your change touches; do one full run before asking the owner to try a preview. When a change touches the database (`supabase/`), sign-in, file storage, or how lists, search or filters are read, make that last full run with `database` set to `staging`: the shared one on Supabase's own servers, one run at a time. Give it a Vercel preview address only when the change touches the job clock, the worker's address, the real AI or Vercel itself, with `only` set to the checks you need (for example `job clock`): Vercel's free plan allows 4 hours of CPU per 30 days, and going over it stops the live app too.
- `pnpm --filter @shoebox/db gen`: regenerates the database types in `packages/db/src/database.ts` from the migrations, using the same Postgres. Run it after every migration change; CI fails if the file is out of date.
- `node scripts/decision-log.mjs --check`: checks the decision files' names (`node --test scripts/decision-log.test.mjs` tests the script). Without `--check` it rebuilds the two full pages; only the nightly workflow commits those.
- The Design system page is at http://localhost:3000/design.
