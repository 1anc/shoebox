# Bookmarking app

**Shoebox** is a personal bookmarking app. It starts with one person (the owner) and replaces Raindrop.io and LifeFeed.ai. It is built so it can later be self-hosted or shared, with each person's library kept private. The plan is:

- Fast saving from the Android share sheet and from Vivaldi.
- Full Reddit capture, including nested comments.
- Several categories per bookmark, with AI suggestions.
- Snapshots so links never die.
- Excellent search.
- A Rediscover feed.

## Where things are written down

The repository is the single source of truth. Each fact lives in exactly one place.

| File | What it holds |
|---|---|
| [CLAUDE.md](CLAUDE.md) | The rules every Claude Code session follows |
| [docs/spec.md](docs/spec.md) | What the app does: every feature's behaviour, edge cases and acceptance checks |
| [docs/architecture.md](docs/architecture.md) | How the code is organised, shared patterns, and the data model |
| [docs/decisions.md](docs/decisions.md) | Every decision and why it was made, newest first. Made each night from [docs/decisions/](docs/decisions/), one file per decision |
| [docs/design-decisions.md](docs/design-decisions.md) | Every UI and UX decision the owner has made. Made each night from [docs/design-decisions/](docs/design-decisions/), one folder per screen |
| [design/prototype/](design/prototype/) | The clickable prototype, a reference for the screens |
| GitHub Issues | Bugs, ideas and the work queue, with one milestone per phase |

Once the first database migration exists, the files in `supabase/migrations/` become the final word on the data model.
