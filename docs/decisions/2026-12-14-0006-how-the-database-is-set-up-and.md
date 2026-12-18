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
