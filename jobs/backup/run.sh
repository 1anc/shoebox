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
# A backup is a gzip-compressed JSON file encrypted with GnuPG (AES-256). To open one
# on your own computer: gpg --decrypt FILE.json.gz.gpg | gunzip > backup.json
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
keep=30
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

export_db() {
  psql "$DB_URL" -X -q -At -v ON_ERROR_STOP=1 -f "$here/export.sql" > "$work/backup.json"
  jq -e '.format == "shoebox-backup"' "$work/backup.json" > /dev/null
  echo "Exported: $(jq -r '[.tables[] | "\(.name) \(.rows | length)"] | join(", ")' "$work/backup.json")"
}

restore_db() {
  psql "$DB_URL" -X -q -1 -v ON_ERROR_STOP=1 -f "$here/restore.sql" < "$1"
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
