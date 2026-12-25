#!/usr/bin/env bash
# BAK-1: a backup can be restored into another database (spec 8.2).
# Makes a "live" and a "staging" database, backs up live, restores into staging,
# and checks the rows, their owners and that other people's rows stay put.
# Reaches Postgres through PGHOST, PGPORT, PGUSER and PGPASSWORD.
# Then does it all again through run.sh with a library as big as a real one, and
# checks that a hung, cut-off or incomplete backup stops with a message (Issue 197).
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
-- A category inside another one, stored before its parent, as happens when the
-- parent is changed later.
insert into public.categories (id, owner_id, name, parent_id) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Parent', null),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Child', '20000000-0000-0000-0000-000000000001');
update public.categories set color = 'red' where name = 'Parent';
SQL
[ "$(q "$live" "select name from categories limit 1")" = Child ] || fail "the test needs the child category stored first"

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

[ "$(jq -rs 'length - 2 == ([.[-1].rows[]] | add)' "$tmp/backup.json")" = true ] ||
  fail "a backup should be a header, one line per row and an end line with the counts"
for table in jobs sent_changes; do
  [ "$(jq -rn "input.tables | map(.name) | index(\"$table\")" "$tmp/backup.json")" = null ] || fail "$table should not be backed up"
done
[ "$(jq -rs 'map(select(.table == "bookmarks"))[0].row | has("search")' "$tmp/backup.json")" = false ] ||
  fail "generated columns should not be backed up"

psql -X -q -1 -v ON_ERROR_STOP=1 -d "$staging" -f "$jobs/restore.sql" < "$tmp/backup.json" 2> "$tmp/restore.log" ||
  { cat "$tmp/restore.log"; fail "restore failed"; }
grep -q "No account here for 1 of the people" "$tmp/restore.log" || fail "unmatched owners should be counted"
grep -q "@example.com" "$tmp/restore.log" && fail "the log is public, so it should not name anyone"

[ "$(q "$staging" "select count(*) from bookmarks where owner_id = '00000000-0000-0000-0000-0000000000a2'")" = 3 ] ||
  fail "the owner should have exactly their 3 live bookmarks in staging"
[ "$(q "$staging" "select count(*) from bookmarks where title = 'Old staging test'")" = 0 ] ||
  fail "the owner's old staging rows should be replaced"
[ "$(q "$staging" "select count(*) from bookmarks where title = 'Test user keeps this'")" = 1 ] ||
  fail "other people's staging rows should stay"
[ "$(q "$staging" "select count(*) from bookmarks where url = 'https://d.example'")" = 0 ] ||
  fail "rows of owners with no account here should be left out"
[ "$(q "$staging" "select count(*) from jobs")" = 0 ] || fail "no jobs should be restored, or made by restoring"
[ "$(q "$staging" "select p.name from categories c join categories p on p.id = c.parent_id where c.name = 'Child'")" = Parent ] ||
  fail "a category inside another one should be restored, whichever was stored first"
[ "$(q "$staging" "select count(*) from pg_trigger where tgenabled <> 'O'")" = 0 ] || fail "triggers should be back on"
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

# refused <file> <message>: a restore stops, says why and changes nothing.
refused() {
  local before
  before="$(q "$staging" "select count(*) from bookmarks")"
  if psql -X -q -1 -v ON_ERROR_STOP=1 -d "$staging" -f "$jobs/restore.sql" < "$1" 2> "$tmp/bad.log"; then
    fail "this backup should be refused: $2"
  fi
  grep -q "$2" "$tmp/bad.log" || { cat "$tmp/bad.log"; fail "the refusal should say: $2"; }
  [ "$(q "$staging" "select count(*) from bookmarks")" = "$before" ] || fail "a refused restore should change nothing"
  [ "$(q "$staging" "select count(*) from pg_trigger where tgenabled <> 'O'")" = 0 ] || fail "triggers should stay on"
}
jq -c 'if .tables then (.tables[] | select(.name == "bookmarks") | .columns) += ["future_column"] else . end' \
  "$tmp/backup.json" > "$tmp/bad.json"
refused "$tmp/bad.json" "lacks the column"
head -n -1 "$tmp/backup.json" > "$tmp/bad.json"
refused "$tmp/bad.json" "was cut off"
sed 3d "$tmp/backup.json" > "$tmp/bad.json"
refused "$tmp/bad.json" "is incomplete"
# The owner's link points at the staging test user's bookmark.
theirs="$(q "$staging" "select id from bookmarks where title = 'Test user keeps this'")"
category='20000000-0000-0000-0000-000000000001'
{
  head -n -1 "$tmp/backup.json"
  jq -cn --arg b "$theirs" --arg c "$category" '{table: "bookmark_categories", row: {
    id: "40000000-0000-0000-0000-000000000001", owner_id: "00000000-0000-0000-0000-00000000000a",
    bookmark_id: $b, category_id: $c, position: 0, added_by: "user", added_at: "2026-12-01T00:00:00Z",
    created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z"}}'
  tail -n 1 "$tmp/backup.json" | jq -c '.rows.bookmark_categories += 1'
} > "$tmp/bad.json"
refused "$tmp/bad.json" "points at another person"

# A backup from before 24 December 2026 (version 1, one line) can still be restored.
jq -cs '.[1:-1] as $lines | .[0] | .format_version = 1
  | .tables |= map(.name as $n | .rows = [$lines[] | select(.table == $n) | .row])' "$tmp/backup.json" > "$tmp/version1.json"
q "$staging" "delete from bookmarks where url = 'https://a.example'"
psql -X -q -1 -v ON_ERROR_STOP=1 -d "$staging" -f "$jobs/restore.sql" < "$tmp/version1.json" 2> "$tmp/restore.log" ||
  { cat "$tmp/restore.log"; fail "a version 1 backup should still restore"; }
[ "$(q "$staging" "select count(*) from bookmarks where owner_id = '00000000-0000-0000-0000-0000000000a2'")" = 3 ] ||
  fail "a version 1 backup should bring back all 3 bookmarks"

# Tables that point at each other in two loops still export at once.
psql -X -q -v ON_ERROR_STOP=1 -d "$live" <<'SQL'
create table public.loop_a (id uuid primary key, owner_id uuid);
create table public.loop_b (id uuid primary key, owner_id uuid, a uuid references public.loop_a);
create table public.loop_c (id uuid primary key, owner_id uuid, a uuid references public.loop_a);
alter table public.loop_a add b uuid references public.loop_b, add c uuid references public.loop_c;
SQL
timeout 20 psql -X -q -At -v ON_ERROR_STOP=1 -d "$live" -f "$jobs/export.sql" > "$tmp/loops.json" ||
  fail "tables that point at each other should not hold up the backup"
psql -X -q -d "$live" -c "drop table loop_a, loop_b, loop_c cascade" 2> /dev/null

# A library as big as a real one: out of live, through R2 and into staging, with
# run.sh itself. "aws" is a stand-in that keeps the files in a folder.
psql -X -q -v ON_ERROR_STOP=1 -d "$live" -f "$here/backup/big-library.sql"
mkdir -p "$tmp/bin" "$tmp/r2/bucket/backups/nightly"
cat > "$tmp/bin/aws" <<'AWS'
#!/usr/bin/env bash
set -euo pipefail
here_path() { printf '%s' "${1/#s3:\/\//$FAKE_R2/}"; }
shift 2 # --endpoint-url <address>
case "$1 $2" in
  "s3api list-objects-v2") cd "$FAKE_R2/$4" && find "$6" -type f | jq -R '{Key: .}' | jq -s '{Contents: .}' ;;
  "s3 cp") cp "$(here_path "$4")" "$(here_path "$5")" ;;
  "s3 rm") rm "$(here_path "$4")" ;;
esac
AWS
chmod +x "$tmp/bin/aws"
run() { # <database> <run.sh arguments>
  local db="$1"
  shift
  env PATH="${RUN_PATH:-$tmp/bin:$PATH}" FAKE_R2="$tmp/r2" DB_URL="dbname=$db" BACKUP_PASSPHRASE=made-up \
    R2_ACCOUNT_ID=x R2_ACCESS_KEY_ID=x R2_SECRET_ACCESS_KEY=x R2_BUCKET=bucket "$jobs/run.sh" "$@" > "$tmp/run.log" 2>&1
}
stored() { find "$tmp/r2/bucket/backups/nightly" -type f | wc -l; }
for n in $(seq 10 40); do echo old > "$tmp/r2/bucket/backups/nightly/2026-01-${n}.json.gz.gpg"; done

# A backup that lost a row is not kept, and no older one is removed.
mkdir "$tmp/lossy"
printf '#!/usr/bin/env bash\n"%s" "$@" | sed 5d\n' "$(command -v psql)" > "$tmp/lossy/psql"
chmod +x "$tmp/lossy/psql"
if RUN_PATH="$tmp/lossy:$tmp/bin:$PATH" run "$live" backup nightly; then fail "a backup with a missing row should fail"; fi
grep -q "missing rows" "$tmp/run.log" || { cat "$tmp/run.log"; fail "it should say that rows are missing"; }
[ "$(stored)" = 31 ] || fail "a failed backup should not touch the stored ones"

run "$live" backup nightly || { tail -n 20 "$tmp/run.log"; fail "a big library should be backed up"; }
[ "$(stored)" = 30 ] || fail "the newest 30 backups should be kept"
run "$staging" restore nightly || { tail -n 20 "$tmp/run.log"; fail "a big library should be restored"; }
# Every row of every table, compared under one owner id.
rows() { # <database> <the owner's id there>
  psql -X -q -At -v ON_ERROR_STOP=1 -d "$1" -f "$jobs/export.sql" |
    jq -cS --arg me "$2" 'select(.row.owner_id == $me) | .row.owner_id = "me"' | LC_ALL=C sort
}
rows "$live" 00000000-0000-0000-0000-00000000000a > "$tmp/live.txt"
rows "$staging" 00000000-0000-0000-0000-0000000000a2 > "$tmp/staging.txt"
[ "$(wc -l < "$tmp/live.txt")" -gt 60000 ] || fail "the big library should be big"
cmp "$tmp/live.txt" "$tmp/staging.txt" || fail "every row of every table should come back exactly"

# A restore that fails doesn't put anything of the owner's in the public log.
q "$staging" "alter table bookmarks add constraint no_käse check (title not like 'Käse%') not valid"
if run "$staging" restore nightly; then fail "this restore should fail"; fi
grep -q "no_käse" "$tmp/run.log" || { cat "$tmp/run.log"; fail "the log should say what went wrong"; }
grep -qE "Käse|a\.example|@example" "$tmp/run.log" && fail "the log should not quote a bookmark or an address"

# A database that doesn't answer stops the backup with a message.
psql -X -q -d "$live" -c "begin; lock table bookmarks; select pg_sleep(15)" > /dev/null 2>&1 &
locker=$!
sleep 1
if BACKUP_LIMIT=3 run "$live" backup nightly; then fail "a stuck backup should fail"; fi
grep -q "took longer than 3 seconds" "$tmp/run.log" || { cat "$tmp/run.log"; fail "a stuck backup should say so"; }
psql -X -q -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$live' and query like '%pg_sleep%' and pid <> pg_backend_pid()" > /dev/null
wait "$locker" 2> /dev/null || true

echo "BAK-1 backup and restore checks passed"
