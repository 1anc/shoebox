**2026-12-19: A worker hands back a job type it doesn't know (architecture pattern 1).**

All previews share one staging database, so an older preview's worker can claim a job of a type that a newer branch just added (seen with `suggest_icon`). Before, it crashed on the missing handler and the job ended up retried or failed by a worker that couldn't run it. Now it puts the job back in the queue for 10 minutes without using up a try, so a worker that knows the type runs it. On live this doesn't happen, because live runs one version.
