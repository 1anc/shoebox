#!/usr/bin/env bash
# Regenerates src/database.ts from the migrations (architecture pattern 4).
# Never edit src/database.ts by hand: change a migration, then run
# `pnpm --filter @shoebox/db gen`. CI fails if the file is out of date.
# Needs a Postgres server reachable over TCP through PGHOST, PGPORT, PGUSER
# and PGPASSWORD (the same one the database checks use).
set -euo pipefail
cd "$(dirname "$0")"
db="shoebox_types_$$"
trap 'psql -q -X -d postgres -c "drop database if exists $db" >/dev/null' EXIT
../../supabase/tests/fresh-db.sh "$db"
url="postgresql://${PGUSER:-postgres}:${PGPASSWORD:-}@${PGHOST:-127.0.0.1}:${PGPORT:-5432}/$db?sslmode=disable"
../../node_modules/.bin/supabase gen types --remote="$url" --schema public --log-level error \
  | sed -n '/^export type Json/,$p' > src/database.ts
# (sed drops any notices the CLI prints before the types.)
../../node_modules/.bin/prettier --write src/database.ts > /dev/null
