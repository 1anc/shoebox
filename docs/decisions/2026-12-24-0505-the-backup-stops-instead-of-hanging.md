**2026-12-24: The backup's export stops with an error after 5 minutes, or after waiting 1 minute for a locked table, instead of hanging.**

The backup test for #168 hung for 15 minutes on the staging database without saying why. A normal backup takes under a minute. When GitHub cuts the job off, the query keeps running in the database, so a limit inside the database is what stops it.

The walk that puts tables in parent-to-child order now also counts each table once per depth. Before, tables that point at each other in two loops made it practically endless. No table on live does that today, but one new link could have stopped the nightly backups.
