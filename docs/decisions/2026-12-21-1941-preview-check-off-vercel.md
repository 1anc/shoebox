**2026-12-21: The preview check runs the app on GitHub's machine, not on Vercel.**

Vercel's free plan allows 4 hours of Active CPU per 30 days, and warned at 75% a week after the app went up. Going over it pauses every project, the live app included, and Vercel doesn't switch a paused free team back on by itself ([Vercel's docs](https://vercel.com/docs/functions/usage-and-pricing)). The preview check browsed Vercel previews with a real browser, 49 times on 2026-12-21 alone. GitHub's machines are free for a public repository.

So the workflow now builds the branch, starts it on the machine that runs the browser and uses the same staging database. A Vercel preview address can still be given, for changes to the job clock, the real AI or Vercel itself.

Downsides:

- Problems that only happen on Vercel (its time limits, its network, its region) are not caught by the default run.
- The job clock check is skipped without an address, because Supabase can only call a public one. The default run also points staging's clock at nowhere, so an old preview is no longer woken to do its jobs. Retries on staging therefore don't run by themselves between checks.
- The AI steps use the stand-in, because only Vercel has the AI key.
