# Search golden set (spec SRCH-2)

Searches, each with the bookmark that should come first. A change that makes any of them worse can't be merged (CLAUDE.md, "Changing things safely", rule 2).

There are two sets. They use the same test, `golden.test.mjs`.

## The public set (this folder)

- `searches.json`: 30 searches over a made-up library. They copy the kinds of searches the owner really makes (product names, German words, typos, plurals, words only in the category or the link), but every bookmark is invented.
- `made-up-library.mjs`: the made-up library, about 8,600 bookmarks with the shape of a real one. The hand-written `targets` are what the searches expect; the rest is generated with a fixed seed.
- CI runs it on every pull request through `supabase/tests/golden-search.test.mjs`. Locally: `node --test tests/golden/golden.test.mjs` (needs Postgres, as for `supabase/tests/run.sh`).

Each search has:

- `search`: what is typed.
- `expect`: the link of the bookmark that should come first.
- `title`: that bookmark's title, only to make the file easy to read.
- `checks`: what the search tests, in a few words.
- `best`: the best place the bookmark has reached so far (1 = top). The test fails if it lands lower. `null` means search can't find it yet: it shows as "todo" and doesn't fail.

## The owner's private set

The owner's real searches and real library are never in this repository: the searches alone would show what they've saved. They are kept privately and run with the same test:

```
GOLDEN_SEARCHES=<private searches.json> GOLDEN_LIBRARY=<private library.csv> node --test tests/golden/golden.test.mjs
```

In this mode the output names searches only by number ("search #4") and never shows a search, a title or a link, so the run can be shown publicly. The library CSV has the columns `id, title, excerpt, url, folder, tags, created, favorite` (a Raindrop export, without notes or highlights).

Where it lives: `golden/private.tar.gz.gpg` in the backup bucket on R2 (`docs/backup.md`), a `.tar.gz` of `searches.json` and `library.csv`, encrypted with GnuPG (AES-256) using the `GOLDEN_PASSPHRASE` secret. CI's database job runs `run-private.sh` on every pull request: it downloads the file, decrypts it and runs the test. Without the secret (a pull request from a fork) the step is skipped.

To change the private set, decrypt it, edit it, encrypt it again and upload it over the old file:

```
gpg --decrypt private.tar.gz.gpg | tar -xz
tar -czf private.tar.gz searches.json library.csv
gpg --symmetric --cipher-algo AES256 -o private.tar.gz.gpg private.tar.gz
```

## Adding a search

1. Add an entry with `"best": null`.
2. Run the set with `GOLDEN_UPDATE=1` in front. It prints every place and records any better place in `best`.
3. Commit the file (public set), or encrypt it and upload it again (private set).

When the owner reports a search that gave a bad result, it goes in the private set.

## When search gets better

A change that improves search raises some places. Run step 2 above, for both sets, so the new places become the bar.
