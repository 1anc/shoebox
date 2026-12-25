# Backups

Spec section 8.2. The `Backup` workflow (`.github/workflows/backup.yml`) runs `jobs/backup/run.sh` on GitHub's machines.

- **Every night** at about 01:17 UTC, the live database is saved to Cloudflare R2 as one encrypted file. The newest 30 are kept.
- **Before any migration on live**, another backup is taken. If it fails, the migration doesn't run.
- **On the 3rd of every month**, the newest nightly backup is restored into staging and every table's row count is checked (`BAK-1`). Your own staging bookmarks are replaced by your live ones; other staging accounts (such as the preview-check test user) are left alone.
- **If a nightly backup or a restore test fails**, a GitHub Issue labelled `bug` and `sev:urgent` is opened, and GitHub emails you. Settings › Background work will show this too once the Settings screen is built (Issue #34).

## What's in a backup

One JSON file with every table of your data, one line per row: bookmarks (Trash included) and every table added later. The first line lists the tables, and the last line says how many rows each one has, so a file that was cut off is noticed. The background-work queue (`jobs`) and the list of requests that have arrived (`sent_changes`) are left out, because they only hold work in progress. The file is compressed with gzip and encrypted with GnuPG (AES-256) using your backup passphrase.

Files stored in R2 (snapshots, pictures, uploaded files) aren't in the nightly backup. They have one copy (spec 8.2).

R2 folders, in the `shoebox-backups` bucket:

| Folder | What |
|---|---|
| `backups/live/nightly/` | The nightly backups |
| `backups/live/before-migration/` | Backups taken before live migrations |
| `backups/staging/test/` | Test runs from pull requests that change the backup |

Each keeps its newest 30.

Backups made before 24 December 2026 have everything on one line. They can still be restored.

## If a backup gets stuck

Reading the database, and restoring into it, each stop with a message after 5 minutes. The library is sent row by row, because asking the database for all of it in one piece used up its memory (Issue #197). A backup with missing rows is not uploaded, and the older ones stay.

## Setting up R2 (the owner, once)

Never paste these values into a chat or a file. They only go into GitHub's secrets.

1. Sign in at [dash.cloudflare.com](https://dash.cloudflare.com) (create a free account if needed).
2. Open **Storage & databases › R2 › Overview** and turn R2 on. Cloudflare asks for a card or PayPal even for the free plan. The free plan includes 10 GB, and our backups are far smaller.
3. **Create bucket**: name it `shoebox-backups`, leave the location on **Automatic** and the storage class on **Standard**.
4. Back on the R2 overview, open **API Tokens › Manage** (or "Manage R2 API tokens") and **Create Account API token**:
   - Name: `shoebox-backup`
   - Permissions: **Object Read & Write**
   - Specify bucket: **Apply to specific buckets only** › `shoebox-backups`
   - TTL: **Forever**

   The next page shows an **Access Key ID** and a **Secret Access Key** once. Keep the page open for step 6. Your **Account ID** is shown on the R2 overview page.
5. In your password manager, make a new entry **Shoebox backup passphrase** with a generated password of 30 or more characters. Without it no backup can be opened, so it must not be lost.
6. On GitHub: the repository › **Settings › Secrets and variables › Actions › New repository secret**. Add these five:

   | Name | Value |
   |---|---|
   | `R2_ACCOUNT_ID` | the Account ID |
   | `R2_ACCESS_KEY_ID` | the Access Key ID |
   | `R2_SECRET_ACCESS_KEY` | the Secret Access Key |
   | `R2_BUCKET` | `shoebox-backups` |
   | `BACKUP_PASSPHRASE` | the passphrase from step 5 |

## Running it by hand

Actions tab › **Backup** › **Run workflow**, then pick "backup live" or "restore test into staging".

## Opening a backup on your own computer

Download the file from the R2 bucket in the Cloudflare dashboard, then in a terminal:

```
gpg --decrypt FILE.json.gz.gpg | gunzip > backup.json
```

It asks for the backup passphrase. `backup.json` can be opened in any text editor.

## Restoring for real

`jobs/backup/run.sh restore <folder>` restores the newest backup in a folder into the database in `DB_URL`, matching each person by email. It changes nothing unless every table's row count matches. Restoring into live is a rare, manual step: ask Claude, and check the restore on staging first.
