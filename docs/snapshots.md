# Snapshots (saved copies)

Spec section 8.3. The `Snapshots` workflow (`.github/workflows/snapshots.yml`) runs `jobs/snapshots` on GitHub's machines.

- **Every 4 hours** it asks the live database how many pages need a copy. When none do, it stops at once (a few seconds of GitHub time).
- Otherwise it opens each new link in a headless Chromium browser, waits for the page to settle, scrolls down so lazy pictures load, and saves **one self-contained HTML file** to R2: the page's text and layout, its stylesheets and fonts, and its pictures up to **3 MB** per copy (pictures past that are left out). The file is compressed before it's stored.
- The copy has **no scripts**: they are removed, and the file carries a Content-Security-Policy that blocks any script and any request to the outside, so a saved copy can never act inside Shoebox (architecture pattern 11). Changes the page's scripts made before saving (such as content they loaded) are kept.
- A copy that fails is tried again after about 4 hours, a day and 3 days. Pages that can't be copied are marked failed straight away, with the reason: a missing page (404), a file such as a PDF (copies of files come later), and a link into a private network.
- Up to 40 copies per run, and at most 15 minutes. Imported bookmarks are left out: their copies come from Raindrop first, in batches you start yourself (Issue #29). Reddit links are left out too: the phone makes their copy, because Reddit blocks GitHub's machines.

Where things are:

| What | Where |
|---|---|
| Which pages need a copy, and each copy's status | the `snapshots` table (`archive` module, `packages/core/src/archive.ts`) |
| Making one copy | `jobs/snapshots/capture.ts` and `serialize.ts` |
| The batch | `jobs/snapshots/run.ts` |
| Files | R2 bucket `shoebox-files-live` (or `shoebox-files-staging`), key `<owner>/snapshots/<bookmark>/<snapshot>.html` |

## Setting up (the owner, once)

Never paste these values into a chat or a file. They only go into GitHub's secrets (and, for the Saved copy tab, Vercel's).

1. At [dash.cloudflare.com](https://dash.cloudflare.com) › **Storage & databases › R2 › Overview**, **Create bucket** twice: `shoebox-files-live` and `shoebox-files-staging`. Location **Automatic**, storage class **Standard**.
2. **API Tokens › Manage › Create Account API token**:
   - Name: `shoebox-files`
   - Permissions: **Object Read & Write**
   - Specify bucket: **Apply to specific buckets only** › both `shoebox-files-live` and `shoebox-files-staging`
   - TTL: **Forever**

   Keep the page with the **Access Key ID** and **Secret Access Key** open for the next steps. This key can't reach the backups.
3. Supabase › the **live** project › **Settings › API Keys** › **Secret keys**: copy the secret key (or create one named `github-snapshots`).
4. On GitHub: the repository › **Settings › Secrets and variables › Actions › New repository secret**. Add these three (`R2_ACCOUNT_ID` and `STAGING_SECRET_KEY` are already there):

   | Name | Value |
   |---|---|
   | `R2_FILES_ACCESS_KEY_ID` | the Access Key ID from step 2 |
   | `R2_FILES_SECRET_ACCESS_KEY` | the Secret Access Key from step 2 |
   | `LIVE_SECRET_KEY` | the live secret key from step 3 |

5. On Vercel (for the Saved copy tab): the project › **Settings › Environment Variables**, add these three for **all environments**: `R2_ACCOUNT_ID` (the same Account ID), `R2_FILES_ACCESS_KEY_ID` and `R2_FILES_SECRET_ACCESS_KEY` (the values from step 2). Claude sets the bucket name for each environment, which isn't secret.

## Running it by hand

Actions tab › **Snapshots** › **Run workflow**, pick staging or live and how many pages. The run's page shows how many copies were saved and why any failed.
