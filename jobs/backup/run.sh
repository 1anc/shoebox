#!/usr/bin/env bash
# Nightly backup and restore test (spec 8.2). Run by .github/workflows/backup.yml.
#
#   jobs/backup/run.sh backup  <folder>   Export the database in DB_URL, encrypt it and
#                                         upload it to R2 under backups/<folder>/,
#                                         then keep only the newest 30 there.
#   jobs/backup/run.sh restore <folder>   Download the newest backup in backups/<folder>/,
#                                         decrypt it and restore it into DB_URL (BAK-1).
#   jobs/backup/run.sh roundtrip          Export DB_URL and restore it straight back,
#                                         without R2. Checks the database connection.
#
# Settings, from the environment (never from the code):
#   DB_URL, PGPASSWORD      the database to read or restore into
#   BACKUP_PASSPHRASE       encrypts the backups; the owner keeps a copy in their password manager
#   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
#
# Reading or restoring the database stops with an error after BACKUP_LIMIT seconds
# (default 300) instead of hanging.
#
# A backup is a gzip-compressed JSON file (one line per row, see export.sql)
# encrypted with GnuPG (AES-256). To open one
# on your own computer: gpg --decrypt FILE.json.gz.gpg | gunzip > backup.json
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
keep=30
limit="${BACKUP_LIMIT:-300}"
export PGCONNECT_TIMEOUT=30
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

need() {
  for name in "$@"; do
    if [ -z "${!name:-}" ]; then
      echo "::error::The setting $name is missing. See the R2 setup steps in docs/backup.md." >&2
      exit 1
    fi
  done
}

r2() {
  AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
    AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required \
    AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
    aws --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" "$@"
}

# Keys in backups/<folder>/, oldest first. Names are times, so they sort by date.
list_keys() {
  r2 s3api list-objects-v2 --bucket "$R2_BUCKET" --prefix "backups/$1/" --output json |
    jq -r '.Contents // [] | .[].Key' | sort
}

# db <what it is doing> <psql arguments>: runs psql, and says so if it takes too long.
# Errors are terse: the details can quote a bookmark, and these logs are public.
db() {
  local doing="$1" code=0
  shift
  timeout --kill-after=10 "$limit" psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=terse "$@" || code=$?
  if [ "$code" -eq 124 ] || [ "$code" -eq 137 ]; then
    echo "::error::$doing took longer than $limit seconds, so it was stopped." >&2
  elif [ "$code" -ne 0 ]; then
    echo "::error::$doing failed (psql exit code $code). The reason is above." >&2
  fi
  return "$code"
}

export_db() {
  db "Reading the database for the backup" -At -f "$here/export.sql" > "$work/backup.json"
  # Every row must have arrived: count the lines and compare with the end line.
  jq -n -r '
    input as $head
    | if $head.format != "shoebox-backup" then error("This is not a Shoebox backup") else . end
    | reduce inputs as $line ({rows: ($head.tables | map({(.name): 0}) | add // {}), end: null};
        if .end then error("There is something after the end line")
        elif $line.end then .end = $line
        else .rows[$line.table] += 1 end)
    | if .end == null then error("The backup was cut off")
      elif .rows != .end.rows then error("The backup is missing rows: \(.rows) but the database has \(.end.rows)")
      else "Exported: " + (.rows | to_entries | map("\(.key) \(.value)") | join(", ")) end
  ' "$work/backup.json" || {
    echo "::error::The backup is not complete, so it was not kept. The reason is above." >&2
    return 1
  }
}

restore_db() {
  db "Restoring the backup" -1 -f "$here/restore.sql" < "$1"
}

encrypt() {
  gzip -9 < "$work/backup.json" |
    gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 \
      --symmetric --cipher-algo AES256 --output "$1" 3<<< "$BACKUP_PASSPHRASE"
}

decrypt() {
  gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$1" 3<<< "$BACKUP_PASSPHRASE" |
    gunzip > "$2"
}

case "${1:-}" in
  backup)
    folder="${2:?folder}"
    need DB_URL BACKUP_PASSPHRASE R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET
    export_db
    file="$work/backup.json.gz.gpg"
    encrypt "$file"
    # Check the file opens with the passphrase before trusting it.
    decrypt "$file" "$work/check.json"
    cmp -s "$work/backup.json" "$work/check.json"
    key="backups/$folder/$(date -u +%Y-%m-%dT%H%M%SZ).json.gz.gpg"
    r2 s3 cp --only-show-errors "$file" "s3://$R2_BUCKET/$key"
    echo "Uploaded $key ($(du -h "$file" | cut -f1))"
    # Keep the newest $keep. Only reached after the new backup is safely stored.
    mapfile -t keys < <(list_keys "$folder")
    old=$((${#keys[@]} - keep))
    for ((i = 0; i < old; i++)); do
      r2 s3 rm --only-show-errors "s3://$R2_BUCKET/${keys[i]}"
      echo "Removed old backup ${keys[i]}"
    done
    ;;
  restore)
    folder="${2:?folder}"
    need DB_URL BACKUP_PASSPHRASE R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET
    key="$(list_keys "$folder" | tail -n 1)"
    if [ -z "$key" ]; then
      echo "::error::There is no backup in backups/$folder/ to restore." >&2
      exit 1
    fi
    echo "Restoring $key"
    r2 s3 cp --only-show-errors "s3://$R2_BUCKET/$key" "$work/backup.json.gz.gpg"
    decrypt "$work/backup.json.gz.gpg" "$work/restore.json"
    restore_db "$work/restore.json"
    ;;
  roundtrip)
    need DB_URL
    export_db
    restore_db "$work/backup.json"
    ;;
  *)
    echo "Usage: $0 backup <folder> | restore <folder> | roundtrip" >&2
    exit 2
    ;;
esac
