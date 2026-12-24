#!/usr/bin/env bash
# BAK-1: a backup can be restored into another database (spec 8.2).
# Makes a "live" and a "staging" database, backs up live, restores into staging,
# and checks the rows, their owners and that other people's rows stay put.
# Reaches Postgres through PGHOST, PGPORT, PGUSER and PGPASSWORD.
# Usage: supabase/tests/backup.sh
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
jobs="$here/../../jobs/backup"
live="shoebox_bak_live_$$"
staging="shoebox_bak_staging_$$"
tmp="$(mktemp -d)"
cleanup() {
  for db in "$live" "$staging"; do psql -q -X -d postgres -c "drop database if exists $db" >/dev/null; done
  rm -rf "$tmp"
}
trap cleanup EXIT
q() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$1" -c "$2"; }
fail() { echo "FAIL: $1" >&2; exit 1; }

"$here/fresh-db.sh" "$live"
"$here/fresh-db.sh" "$staging"

# Live: The owner with three bookmarks (one in Trash, one with emoji and a line break),
# a second person with one, and a job that must not be copied.
psql -X -q -v ON_ERROR_STOP=1 -d "$live" <<'SQL'
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'owner@example.com'),
  ('00000000-0000-0000-0000-00000000000b', 'other@example.com');
insert into public.bookmarks (id, owner_id, url, title, note, saved_via, deleted_at) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'https://a.example', 'Käse 🧀', e'line one\nline "two" \\ back', 'web', null),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'https://b.example', 'B', '', 'android', null),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'https://c.example', 'In Trash', '', 'web', now()),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000b', 'https://d.example', 'D', '', 'web', null);
insert into public.jobs (owner_id, type, bookmark_id) values
  ('00000000-0000-0000-0000-00000000000a', 'fetch_details', '10000000-0000-0000-0000-000000000001');
-- Opens and a repeat save (Save history, #16).
update public.bookmarks set open_count = 3, last_opened_at = '2026-12-01 09:00+00'
  where id = '10000000-0000-0000-0000-000000000002';
insert into public.activity_events (owner_id, bookmark_id, event, device, at) values
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', 'saved', 'extension', '2026-11-30 18:00+00'),
  ('00000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-000000000002', 'opened', 'web', '2026-12-01 09:00+00');
SQL

# Staging: The owner has a different id and an old test bookmark; a test user has one
# bookmark that must survive. "other@example.com" has no account here.
psql -X -q -v ON_ERROR_STOP=1 -d "$staging" <<'SQL'
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a2', 'owner@example.com'),
  ('00000000-0000-0000-0000-0000000000c2', 'test@example.com');
insert into public.bookmarks (owner_id, url, title, saved_via) values
  ('00000000-0000-0000-0000-0000000000a2', 'https://old.example', 'Old staging test', 'web'),
  ('00000000-0000-0000-0000-0000000000c2', 'https://test.example', 'Test user keeps this', 'web');
SQL

psql -X -q -At -v ON_ERROR_STOP=1 -d "$live" -f "$jobs/export.sql" > "$tmp/backup.json"

[ "$(wc -l < "$tmp/backup.json")" -eq 1 ] || fail "the backup should be one line of JSON"
[ "$(jq -r '.tables | map(.name) | index("jobs")' "$tmp/backup.json")" = "null" ] || fail "jobs should not be backed up"
[ "$(jq -r '.tables | map(.name) | index("sent_changes")' "$tmp/backup.json")" = "null" ] || fail "sent_changes should not be backed up"
[ "$(jq -r '.tables[] | select(.name=="bookmarks") | .rows[0] | has("search")' "$tmp/backup.json")" = "false" ] ||
  fail "generated columns should not be backed up"

psql -X -q -1 -v ON_ERROR_STOP=1 -d "$staging" -f "$jobs/restore.sql" < "$tmp/backup.json" 2> "$tmp/restore.log" ||
  { cat "$tmp/restore.log"; fail "restore failed"; }
grep -q "No account here for: other@example.com" "$tmp/restore.log" || fail "unmatched owners should be listed"

[ "$(q "$staging" "select count(*) from bookmarks where owner_id = '00000000-0000-0000-0000-0000000000a2'")" = 3 ] ||
  fail "the owner should have exactly their 3 live bookmarks in staging"
[ "$(q "$staging" "select count(*) from bookmarks where title = 'Old staging test'")" = 0 ] ||
  fail "the owner's old staging rows should be replaced"
[ "$(q "$staging" "select count(*) from bookmarks where title = 'Test user keeps this'")" = 1 ] ||
  fail "other people's staging rows should stay"
[ "$(q "$staging" "select count(*) from bookmarks where url = 'https://d.example'")" = 0 ] ||
  fail "rows of owners with no account here should be left out"
[ "$(q "$staging" "select count(*) from jobs")" = 0 ] || fail "no jobs should be restored"
[ "$(q "$staging" "select note from bookmarks where id = '10000000-0000-0000-0000-000000000001'")" = "$(printf 'line one\nline "two" \\ back')" ] ||
  fail "text should arrive exactly"
[ "$(q "$staging" "select title from bookmarks where id = '10000000-0000-0000-0000-000000000001'")" = "Käse 🧀" ] ||
  fail "emoji and umlauts should arrive exactly"
[ "$(q "$staging" "select count(*) from bookmarks where deleted_at is not null")" = 1 ] || fail "Trash should be kept"
[ "$(q "$staging" "select open_count from bookmarks where id = '10000000-0000-0000-0000-000000000002'")" = 3 ] ||
  fail "open counts should be kept"
[ "$(q "$staging" "select count(*) from activity_events where owner_id = '00000000-0000-0000-0000-0000000000a2' and bookmark_id = '10000000-0000-0000-0000-000000000002'")" = 2 ] ||
  fail "the Save history and opens should be kept, under the owner's staging id"
[ "$(q "$staging" "select count(*) from bookmarks where search @@ to_tsquery('simple', 'käse')")" = 1 ] ||
  fail "the search index should be rebuilt"

# A backup with a column this database lacks stops the restore and changes nothing.
jq -c '(.tables[] | select(.name=="bookmarks") | .columns) += ["future_column"]' "$tmp/backup.json" > "$tmp/bad.json"
before="$(q "$staging" "select count(*) from bookmarks")"
if psql -X -q -1 -v ON_ERROR_STOP=1 -d "$staging" -f "$jobs/restore.sql" < "$tmp/bad.json" 2> "$tmp/bad.log"; then
  fail "a backup with an unknown column should be refused"
fi
grep -q "lacks the column" "$tmp/bad.log" || { cat "$tmp/bad.log"; fail "the refusal should say why"; }
[ "$(q "$staging" "select count(*) from bookmarks")" = "$before" ] || fail "a refused restore should change nothing"

# Tables that point at each other in two loops still export at once.
psql -X -q -v ON_ERROR_STOP=1 -d "$live" <<'SQL'
create table public.loop_a (id uuid primary key, owner_id uuid);
create table public.loop_b (id uuid primary key, owner_id uuid, a uuid references public.loop_a);
create table public.loop_c (id uuid primary key, owner_id uuid, a uuid references public.loop_a);
alter table public.loop_a add b uuid references public.loop_b, add c uuid references public.loop_c;
SQL
timeout 20 psql -X -q -At -v ON_ERROR_STOP=1 -d "$live" -f "$jobs/export.sql" > "$tmp/loops.json" ||
  fail "tables that point at each other should not hold up the backup"

echo "BAK-1 backup and restore checks passed"
