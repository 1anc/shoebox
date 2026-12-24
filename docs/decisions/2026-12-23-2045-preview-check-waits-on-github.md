**2026-12-23: On GitHub's machine, the preview check waits up to 15 seconds for the server, and each check first lets the previous check's background jobs finish.**

Since the preview check moved off Vercel (2026-12-21), the app under test runs on a GitHub machine in the US, while the staging database is in Frankfurt. Every database call crosses the Atlantic, so server answers take about 2.5 times as long as on Vercel, which sits next to the database. For example, Archive's server answer went from about 1 s to about 2.6 s, and a page load sometimes took more than 5 s. Many checks waited Playwright's default 5 s for the server and failed at random (PRs 119, 125 and 133 on 2026-12-23). The waits for the server are now 15 s there, and still 5 s on Vercel. The checks that something shows at once measure that on their own (under 500 ms), so they are as strict as before.

The app also runs every background job in that one server. A job one check started (details, icons, AI tags) could still be running when the next check cleared the test account. The clearing then waited on its rows and timed out (Issue #136), and the job wrote into the next check's fresh data. Clearing now removes the jobs nobody has started, waits up to 60 s for the started ones, and tries a timed-out delete once more.

The live app is not affected: on Vercel it runs next to the database.
