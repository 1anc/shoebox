**2026-12-19: The Vivaldi extension updates with a double-click file, not through the Chrome Web Store.**

Each extension change merged to main is built and put on the `extension-latest` pre-release (`.github/workflows/extension-release.yml`). The extension folder holds `update-shoebox.command`, which downloads that zip, swaps the folder's files and opens `vivaldi://extensions`, where the owner presses Reload.

The owner chose this over an unlisted Chrome Web Store listing (automatic updates, but a $5 fee against the spend-nothing rule, a Google review wait on every update, and a store listing and privacy page to keep) and over updating by hand (several minutes of downloading and moving files each time). The cost is a one-time macOS prompt the first time the file is opened, and one Reload click per update.
