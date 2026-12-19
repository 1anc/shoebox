#!/usr/bin/env bash
# Runs the owner's private search golden set (tests/golden/README.md).
# Downloads golden/private.tar.gz.gpg from the R2 bucket, decrypts it with
# GOLDEN_PASSPHRASE, and runs golden.test.mjs on it. The output shows only
# search numbers and places, never a search, a title or a link.
#
# Needs Postgres (PGHOST, ...) and the secrets GOLDEN_PASSPHRASE, R2_ACCOUNT_ID,
# R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and R2_BUCKET. Without
# GOLDEN_PASSPHRASE (a pull request from a fork, or before the set is set up)
# it is skipped.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"

if [ -z "${GOLDEN_PASSPHRASE:-}" ]; then
  echo "::notice::No GOLDEN_PASSPHRASE secret, so the private search golden set was skipped."
  exit 0
fi
for name in R2_ACCOUNT_ID R2_ACCESS_KEY_ID R2_SECRET_ACCESS_KEY R2_BUCKET; do
  if [ -z "${!name:-}" ]; then
    echo "::error::The setting $name is missing. See docs/backup.md." >&2
    exit 1
  fi
done

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

AWS_ACCESS_KEY_ID="$R2_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$R2_SECRET_ACCESS_KEY" \
  AWS_DEFAULT_REGION=auto AWS_REQUEST_CHECKSUM_CALCULATION=when_required \
  AWS_RESPONSE_CHECKSUM_VALIDATION=when_required \
  aws --endpoint-url "https://$R2_ACCOUNT_ID.r2.cloudflarestorage.com" \
  s3 cp --only-show-errors "s3://$R2_BUCKET/golden/private.tar.gz.gpg" "$work/private.tar.gz.gpg"

gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 \
  --decrypt "$work/private.tar.gz.gpg" 3<<< "$GOLDEN_PASSPHRASE" | tar -xz -C "$work"

GOLDEN_SEARCHES="$work/searches.json" GOLDEN_LIBRARY="$work/library.csv" \
  node --test "$here/golden.test.mjs"
