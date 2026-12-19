#!/bin/bash
# Updates the Shoebox extension in this folder to the newest version.
# Double-click it in Finder. The first time, macOS may ask whether to open it:
# right-click it, choose Open, then Open again.
#
# The whole script sits in braces so bash reads all of it before the folder's
# files (this one included) are replaced.
{
  set -euo pipefail
  here="$(cd "$(dirname "$0")" && pwd)"
  url="${SHOEBOX_EXTENSION_URL:-https://github.com/1anc/shoebox/releases/download/extension-latest/shoebox-extension.zip}"
  if [ ! -f "$here/manifest.json" ]; then
    echo "This file must stay inside the Shoebox extension folder. Nothing was changed."
    exit 1
  fi
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT
  echo "Downloading the newest Shoebox extension..."
  curl -fsSL "$url" -o "$tmp/extension.zip"
  unzip -q "$tmp/extension.zip" -d "$tmp/new"
  if [ ! -f "$tmp/new/manifest.json" ]; then
    echo "The download didn't look right. Nothing was changed."
    exit 1
  fi
  version() { grep -o '"version": *"[^"]*"' "$1/manifest.json" | cut -d'"' -f4; }
  old="$(version "$here")"
  new="$(version "$tmp/new")"
  if [ "$old" = "$new" ]; then
    echo "You already have the newest version ($new). Nothing to do."
    exit 0
  fi
  # Old files out, new ones in (the folder itself stays, so Vivaldi still finds it).
  find "$here" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
  cp -R "$tmp/new/." "$here/"
  echo "Updated from $old to $new."
  echo "Last step: on the Vivaldi page that opens now, click the round arrow on the Shoebox card."
  open -a Vivaldi "vivaldi://extensions" 2>/dev/null || true
  exit 0
}
