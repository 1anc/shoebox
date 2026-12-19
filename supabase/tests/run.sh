#!/usr/bin/env bash
# Runs every migration, then every *.sql check here (privacy first), on a fresh database.
# Then checks that a backup can be restored (backup.sh, BAK-1).
# Needs a Postgres server; set PGHOST, PGPORT, PGUSER (and PGPASSWORD) to reach it.
# Usage: supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")"
db="shoebox_test_$$"
trap 'psql -q -X -d postgres -c "drop database if exists $db" >/dev/null' EXIT
./fresh-db.sh "$db"
# These run in this order, because some count rows the earlier ones added.
ordered="privacy.sql categories.sql filters.sql activity.sql import.sql job-clock.sql page-content.sql search-snippets.sql snapshots.sql"
for check in $ordered; do
  psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f "$check"
done
# Then every other check file here, A to Z. A new check is just a new file that
# runs after these, so pull requests don't clash over this list.
for check in *.sql; do
  case " $ordered stub-supabase.sql " in *" $check "*) continue ;; esac
  psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f "$check"
done
./backup.sh
