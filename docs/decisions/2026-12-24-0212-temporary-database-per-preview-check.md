**2026-12-24: Each preview check makes its own temporary database, instead of waiting for the shared staging one.**

The owner chose this from four options (Issue #158). Every run used to sign in as the same test user in staging, so only one could run at a time. A run takes about 6 minutes; on 2026-12-23 between 19:00 and 21:00 UTC the typical run waited 8.5 minutes first, and the longest wait that week was 18.5 minutes. Staging also pauses for several seconds now and then (Issue #60), which failed some runs for no fault of the change.

Now a run starts Supabase's own local version (database, sign-in and data address, `supabase start`) on its GitHub machine, with the branch's migrations, and throws it away afterwards. It costs nothing on a public repository, uses no Vercel time, and gets no key to the staging database. A staging run and a run of only some checks show under their own names on the pull request, so their pass can't cover a failed full run. Files still go to the staging bucket, under new owner ids that are emptied when the run ends.

Not chosen: only running related steps (a good habit, but the line stays), several test users in staging (the job worker takes any user's jobs, so runs would take each other's), and only making the checks faster.

Downsides:

- It doesn't show problems that only happen on Supabase's own servers: their settings, limits, pauses and distance. So a change to the database, sign-in, file storage, or how lists, search or filters are read gets its last full run with `database` set to `staging`, which still goes one at a time. Applying new migrations to staging on every pull request (`database.yml`) is unchanged.
- The branch is tested with its own migrations only, not with those of other open pull requests. Staging has them all.
- The database is close and fast, so a mistake that only shows when the server is slow is less likely to turn up by chance. The big-library speed check keeps its 1.5 s limit, but its queries take about half as long there as on staging, so a slowdown can hide. The slowed-down tests in `apps/web/e2e` cover that on purpose.
