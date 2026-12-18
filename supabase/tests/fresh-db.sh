#!/usr/bin/env bash
# Creates an empty database with the Supabase stand-in and every migration.
# Usage: supabase/tests/fresh-db.sh <database-name>
# Reaches Postgres through PGHOST, PGPORT, PGUSER and PGPASSWORD.
set -euo pipefail
cd "$(dirname "$0")/.."
db="$1"
PGOPTIONS="-c client_min_messages=warning" psql -v ON_ERROR_STOP=1 -q -X -d postgres -c "drop database if exists $db" -c "create database $db"
run() { psql -v ON_ERROR_STOP=1 -q -X -d "$db" -f "$1"; }
run tests/stub-supabase.sql
for f in migrations/*.sql; do run "$f"; done
