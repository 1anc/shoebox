#!/usr/bin/env node
/*
 * Says whether a pull request changes only text, so CI (.github/workflows/
 * ci.yml) can skip the browser tests. Text means .md files in docs/ and the
 * main CLAUDE.md: no code, build step or browser test reads those. If one ever
 * does, take that file out of isText().
 *
 *   node scripts/text-only.mjs    (prints text_only=true or text_only=false)
 *
 * On a pull request GitHub checks out a merge commit: main (first parent) with
 * the pull request merged in. Comparing it to main gives exactly what the pull
 * request changes. Any doubt answers false, which runs every test.
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const isText = (path) => path === "CLAUDE.md" || /^docs\/.+\.md$/.test(path);

/** The files a merge commit changes. A moved file counts as both its old and new place. */
export function changedFiles(cwd = process.cwd()) {
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  git("rev-parse", "--verify", "HEAD^2"); // fails unless this is a merge commit
  return git("diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD")
    .split("\0")
    .filter(Boolean);
}

export function textOnly(cwd) {
  try {
    const files = changedFiles(cwd);
    return files.length > 0 && files.every(isText);
  } catch (error) {
    console.error(`Couldn't tell what changed, so every test runs. ${error.message}`);
    return false;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(`text_only=${textOnly()}`);
}
