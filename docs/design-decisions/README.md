# Design decisions

Every UI and UX decision the owner has made, grouped by screen, so feedback never has to be given twice. `docs/design-decisions.md` joins them all into one page. That page is made by `scripts/decision-log.mjs` every night (and on demand from the Actions tab), so never edit it by hand.

How to use these files:

- Read `docs/design-decisions.md` before any UI work, in the prototype or the app. Decisions added since last night's page are only in the folders, so also look at the screen's folder.
- Each screen has a folder, such as `090-categories/`. Its `_section.md` holds the heading and the decisions made before 2026-12-18.
- When the owner makes a new decision, add a new file to the screen's folder in the same change, named `YYYY-MM-DD-HHMM-short-name.md` (today's date and the current time in UTC). It holds one dated bullet, written as before, for example `- 2026-12-18 (the owner): …`. Files are added after `_section.md` in name order.
- For a new screen, add a folder named with a number and a short name, such as `200-reminders/`, with a `_section.md` that holds just its heading (`## Reminders`). The number sets where it sits on the page.
- If a decision replaces an older one, mark the old bullet "Replaced (date): see below" and add the new one as a new file. Don't delete old bullets.
- Bigger technical choices go in `docs/decisions/`. Behaviour still goes in `docs/spec.md`.

The clickable prototype lives in `design/prototype/` on `main`. It is a reference for the screens, not app code. What the app does is in `docs/spec.md`.
