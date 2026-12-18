# Decision log

Why things are the way they are. Each decision is its own small file in `docs/decisions/`, so two pull requests never edit the same lines. `docs/decisions.md` joins them all into one page, newest first. That page is made by `scripts/decision-log.mjs` every night (and on demand from the Actions tab), so never edit it by hand.

How to add a decision:

- Add a new file named `YYYY-MM-DD-HHMM-short-name.md`, using today's date and the current time in UTC, for example `2026-12-18-1730-search-ranking-switch.md`. The time only keeps decisions from the same day in order.
- Start it with `**YYYY-MM-DD: The decision in one sentence.**`, the same date as the file name, then say why. Add the Issue and spec section where there is one.
- Old entries are never edited. If a decision changes, add a new file that says which older one it replaces.
- `node scripts/decision-log.mjs --check` checks the names; CI runs it too.

Entries from before 2026-12-18 were moved here from the old single file. Their times (00:01, 00:02 and so on) are placeholders that keep their original order.
