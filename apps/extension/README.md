# Shoebox for Vivaldi

The browser extension (spec section 2.2). It saves the page you're on, or any link you right-click, to your Shoebox library, and puts a ✓ on its toolbar button when the page is already saved.

## Install it in Vivaldi

1. Get the extension folder: unzip `shoebox-extension.zip` (or run `pnpm build` here: the folder is `apps/extension/dist`). Keep the folder somewhere it can stay, such as Documents. Vivaldi loads it from there every time it starts.
2. In Vivaldi, type `vivaldi://extensions` in the address bar and press Enter.
3. Switch on **Developer mode** (top right of that page).
4. Press **Load unpacked** and pick the unzipped folder (the one with `manifest.json` inside).
5. Vivaldi lists **Shoebox**. Vivaldi says it can "read your browsing history": that's how the ✓ knows which page you're on. The list of your saved links stays inside the extension. It also asks for **www.reddit.com**: after you save a Reddit post, it reads the post and its comments from that tab (spec 3).
6. Pin it: click the puzzle-piece (Extensions) button in the toolbar and choose to show Shoebox in the toolbar.

## Connect it to your library

1. Make sure you're signed in to Shoebox in Vivaldi.
2. Click the Shoebox button. It shows **Connect to Shoebox** with your Shoebox's address filled in. To try a preview, paste the preview's address instead.
3. Press **Connect**. For an address other than your own copy, Vivaldi asks once whether the extension may talk to it: allow it.
4. A Shoebox tab opens. Press **Connect** there. It says **Extension connected**, and you can close the tab.

## Updating it

Double-click **update-shoebox.command** inside the extension folder. It downloads the newest version (each change merged to Shoebox is published on the `extension-latest` pre-release), swaps the folder's files, and opens `vivaldi://extensions`. Then press the round arrow (Reload) on the Shoebox card.

The first time, macOS may say it can't check the file: right-click it, choose **Open**, then **Open** again. After that a double-click is enough.

If a new version asks for more access (such as www.reddit.com in 0.2.0), Vivaldi may switch the extension off until you allow it on that card. To update by hand instead, replace the folder's contents with a new `shoebox-extension.zip` and press Reload.

## For developers

- `pnpm build` builds `dist/`. `pnpm test` runs the unit tests and `pnpm test:e2e` the browser tests, which load `dist/` into Chromium against a stand-in Shoebox (`e2e/fake-shoebox.ts`).
- The extension talks only to Shoebox's `/api/extension/*` calls (`apps/web/app/api/extension`), with its own sign-in from `/extension/connect`. See `docs/decisions.md` (2026-12-15).
