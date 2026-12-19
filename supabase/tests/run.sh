#!/usr/bin/env bash
# Runs every migration, then the privacy, category, filter, activity, import, job clock, snapshot, search snippet, AI suggestion, Reddit key and Trash checks, on a fresh database.
# Then checks that a backup can be restored (backup.sh, BAK-1).
# Needs a Postgres server; set PGHOST, PGPORT, PGUSER (and PGPASSWORD) to reach it.
# Usage: supabase/tests/run.sh
set -euo pipefail
cd "$(dirname "$0")"
db="shoebox_test_$$"
trap 'psql -q -X -d postgres -c "drop database if exists $db" >/dev/null' EXIT
./fresh-db.sh "$db"
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f privacy.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f categories.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f filters.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f activity.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f import.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f job-clock.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f page-content.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f search-snippets.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f snapshots.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f ai-suggestions.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f reddit-keys.sql
psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f trash.sql
./backup.sh
