**2026-12-14: How sign-in works (spec 10, Issue #5).**
- The sign-in email holds a link and a 6-digit code. The web screen offers both: type the code, or open the link on the same device. The Android app will use the code.
- Invite-only from day one: new sign-ups are switched off in Supabase, and signing in never creates an account. The owner adds people in the Supabase dashboard until invites are built (Phase 7).
- Supabase's sign-in settings and the email's wording live in the repo (`supabase/config.jsonc`, `supabase/templates/`) and are sent to staging and live by the same GitHub workflow as migrations, so nobody changes them by hand and a self-hosted copy gets the same setup. A small script (`supabase/push-auth-settings.mjs`) sends only the sign-in part, through Supabase's Management API. `supabase config push` was tried first, but it reads every project setting before changing any, so its token would need read access to the whole project.
- A Next.js proxy (`apps/web/proxy.ts`) keeps the sign-in fresh and sends signed-out visitors to the sign-in screen. Until Supabase is set up for a copy, it lets everything through, so previews without a database still show the sample library.
- The rules of the sign-in screen (email and code checks, plain-English error messages) live in the `accounts` module (`packages/core/src/accounts.ts`), free of Next.js, so the Android app can reuse them.

Why: spec 10 asks for an email link plus a code, invite-only sharing and settings kept out of the code. Keeping Supabase's settings in the repo follows the same rule as migrations.
