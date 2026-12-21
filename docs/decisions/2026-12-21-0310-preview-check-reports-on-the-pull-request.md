**2026-12-21: The preview check posts its result on the pull request as a "Preview check" commit status.**

The preview check is started by hand (workflow_dispatch), and GitHub does not show hand-started runs in a pull request's checks list. So nobody watching the pull request, the owner or a Claude thread, saw when it finished; threads had to keep looking at the Actions tab. Now the workflow posts a commit status on the branch's latest commit: "waiting" as soon as it is started, "running" when its turn comes, then passed, failed or cancelled (cancelled means another run took its place in the one-run queue, so start it again). The status links to the run.

A commit status was chosen over a check run because the workflow's own token can write statuses with one extra permission (`statuses: write`) and no app or new service. It is a status, not a required check: main has no required checks. Branches only report once they include this change (merge main into them).
