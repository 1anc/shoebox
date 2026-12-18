#!/usr/bin/env node
/*
 * Builds the two full-history pages from one small file per decision.
 *
 *   docs/decisions/*.md               -> docs/decisions.md (newest first)
 *   docs/design-decisions/<section>/  -> docs/design-decisions.md (by screen)
 *
 * Pull requests add files to the folders and never edit the two pages, so
 * two pull requests never change the same lines. The "Decision log" workflow
 * runs this every night and commits the pages to main (decisions folder,
 * 2026-12-18 entry on one file per decision).
 *
 *   node scripts/decision-log.mjs            write both pages
 *   node scripts/decision-log.mjs --check    check the file names and contents
 *   node scripts/decision-log.mjs --check-pr <base>
 *                                             also fail if this branch edits a page
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DECISIONS = "docs/decisions";
const DESIGN = "docs/design-decisions";
export const PAGES = ["docs/decisions.md", "docs/design-decisions.md"];

// 2026-12-18-1730-short-name.md: date and UTC time of the decision, then a name.
export const ENTRY = /^(\d{4}-\d{2}-\d{2})-([01]\d|2[0-3])[0-5]\d-[a-z0-9]+(-[a-z0-9]+)*\.md$/;
// 010-short-name: sections are listed in this number's order.
const SECTION = /^\d{3}-[a-z0-9]+(-[a-z0-9]+)*$/;

const read = (path) => readFileSync(join(root, path), "utf8").trim();
const list = (path) => readdirSync(join(root, path)).sort();
const generated = (folder) =>
  `<!-- Made by scripts/decision-log.mjs from ${folder}/. Don't edit this page: add a file to ${folder}/ instead (see ${folder}/README.md). -->`;

function entries(folder) {
  return list(folder).filter((name) => name !== "README.md" && name.endsWith(".md"));
}

function sections() {
  return list(DESIGN).filter((name) => statSync(join(root, DESIGN, name)).isDirectory());
}

export function build() {
  const log = entries(DECISIONS)
    .reverse()
    .map((name) => read(`${DECISIONS}/${name}`));
  const decisions = [
    generated(DECISIONS),
    read(`${DECISIONS}/README.md`),
    "---",
    log.join("\n\n---\n\n"),
  ];

  const screens = sections().map((section) => {
    const folder = `${DESIGN}/${section}`;
    const bullets = entries(folder)
      .filter((name) => name !== "_section.md")
      .map((name) => read(`${folder}/${name}`));
    return [read(`${folder}/_section.md`), ...bullets].join("\n");
  });
  const design = [generated(DESIGN), read(`${DESIGN}/README.md`), "---", screens.join("\n\n")];

  return {
    "docs/decisions.md": decisions.join("\n\n") + "\n",
    "docs/design-decisions.md": design.join("\n\n") + "\n",
  };
}

export function problems() {
  const found = [];
  for (const name of entries(DECISIONS)) {
    const match = ENTRY.exec(name);
    if (!match) {
      found.push(
        `${DECISIONS}/${name}: name it YYYY-MM-DD-HHMM-short-name.md (UTC time, lowercase, hyphens)`,
      );
      continue;
    }
    const text = read(`${DECISIONS}/${name}`);
    if (!text.startsWith(`**${match[1]}: `)) {
      found.push(
        `${DECISIONS}/${name}: start with "**${match[1]}: The decision.**", the same date as the file name`,
      );
    }
  }
  for (const section of sections()) {
    const folder = `${DESIGN}/${section}`;
    if (!SECTION.test(section))
      found.push(`${folder}: name it NNN-short-name, for example 200-reminders`);
    if (!existsSync(join(root, folder, "_section.md"))) {
      found.push(
        `${folder}: add _section.md with the screen's heading, for example "## Reminders"`,
      );
    } else if (!/^#{2,3} /.test(read(`${folder}/_section.md`))) {
      found.push(`${folder}/_section.md: start with a "## " or "### " heading`);
    }
    for (const name of entries(folder).filter((n) => n !== "_section.md")) {
      if (!ENTRY.test(name)) {
        found.push(
          `${folder}/${name}: name it YYYY-MM-DD-HHMM-short-name.md (UTC time, lowercase, hyphens)`,
        );
      } else if (!read(`${folder}/${name}`).startsWith("- ")) {
        found.push(
          `${folder}/${name}: write the decision as one "- " bullet, starting with its date`,
        );
      }
    }
  }
  for (const name of list(DESIGN).filter((n) => !sections().includes(n) && n !== "README.md")) {
    found.push(`${DESIGN}/${name}: put each decision in its screen's folder`);
  }
  return found;
}

function editedPages(base) {
  const changed = execFileSync("git", ["diff", "--name-only", `${base}...HEAD`], {
    cwd: root,
    encoding: "utf8",
  })
    .split("\n")
    .filter(Boolean);
  // Only a change to this script itself may change the pages it makes.
  if (changed.includes("scripts/decision-log.mjs")) return [];
  return PAGES.filter((page) => changed.includes(page)).map(
    (page) =>
      `${page} is made from the decision files and must not be edited in a pull request. Undo the change to it (take main's copy) and add your decision as a new file instead: see ${page.replace(".md", "")}/README.md.`,
  );
}

function main(args) {
  const found = problems();
  if (args[0] === "--check-pr") found.push(...editedPages(args[1] ?? "origin/main"));
  if (found.length > 0) {
    for (const problem of found) console.error(`::error::${problem}`);
    process.exit(1);
  }
  if (args[0]?.startsWith("--check")) {
    console.log("Decision files are fine.");
    return;
  }
  for (const [path, text] of Object.entries(build())) writeFileSync(join(root, path), text);
  console.log("Wrote docs/decisions.md and docs/design-decisions.md.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
