#!/usr/bin/env node
/*
 * Fails if a personal detail of the owner is in the code (decisions,
 * 2026-12-18 entry on the public repository). The words to block come from
 * the PRIVACY_BLOCKLIST secret, one per line, so this public file never lists
 * them. Matches ignore case and whole words only. Without the secret (a
 * suggestion from outside, or a local run) the check is skipped.
 *
 *   PRIVACY_BLOCKLIST=... node scripts/privacy-check.mjs [<base commit>]
 *
 * With a base commit it also checks the author and committer of every commit
 * since then.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const words = (process.env.PRIVACY_BLOCKLIST ?? "")
  .split("\n")
  .map((w) => w.trim())
  .filter(Boolean);
if (words.length === 0) {
  console.log("No PRIVACY_BLOCKLIST secret: skipped.");
  process.exit(0);
}

const escape = (w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const patterns = words.map(
  (w) => new RegExp(`(^|[^\\p{L}\\p{N}])${escape(w)}($|[^\\p{L}\\p{N}])`, "iu"),
);
// Says which word by its number only, so the log never shows the word itself.
const hit = (text) => patterns.findIndex((p) => p.test(text));

const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28 });
let found = 0;

for (const file of git("ls-files", "-z").split("\0").filter(Boolean)) {
  const n = hit(file);
  if (n >= 0) {
    console.log(`::error file=${file}::The file name has blocked word #${n + 1}.`);
    found++;
  }
  let text;
  try {
    text = readFileSync(file);
  } catch {
    continue;
  }
  if (text.includes(0)) continue; // binary
  text
    .toString("utf8")
    .split("\n")
    .forEach((line, i) => {
      const w = hit(line);
      if (w >= 0) {
        console.log(
          `::error file=${file},line=${i + 1}::Blocked word #${w + 1} (a personal detail).`,
        );
        found++;
      }
    });
}

const base = process.argv[2];
if (base) {
  for (const line of git("log", "--format=%h %an %ae %cn %ce", `${base}..HEAD`)
    .split("\n")
    .filter(Boolean)) {
    const w = hit(line.slice(line.indexOf(" ") + 1));
    if (w >= 0) {
      console.log(
        `::error::Commit ${line.split(" ")[0]} names blocked word #${w + 1} as its author or committer.`,
      );
      found++;
    }
  }
}

if (found) {
  console.log(`${found} personal detail(s) found. Take them out before merging.`);
  process.exit(1);
}
console.log("No personal details found.");
