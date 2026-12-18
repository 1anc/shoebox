// Tests for scripts/decision-log.mjs. Run: node --test scripts/decision-log.test.mjs
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { build, ENTRY, problems } from "./decision-log.mjs";

test("decision file names need a date, a UTC time and a short name", () => {
  assert.ok(ENTRY.test("2026-12-18-1730-search-ranking-switch.md"));
  assert.ok(ENTRY.test("2026-12-18-0001-single-user.md"));
  assert.ok(!ENTRY.test("2026-12-18-search-ranking-switch.md"), "no time");
  assert.ok(!ENTRY.test("2026-12-18-2460-late.md"), "not a time");
  assert.ok(!ENTRY.test("2026-12-18-1730-Search_Ranking.md"), "capitals and underscores");
  assert.ok(!ENTRY.test("2026-12-18-1730-.md"), "no name");
});

test("the decision files in the repository are all fine", () => {
  assert.deepEqual(problems(), []);
});

test("the decision log page holds every decision once, newest first", () => {
  const page = build()["docs/decisions.md"];
  const files = readdirSync("docs/decisions")
    .filter((name) => name !== "README.md")
    .sort()
    .reverse();
  let last = -1;
  for (const name of files) {
    const text = readFileSync(`docs/decisions/${name}`, "utf8").trim();
    const at = page.indexOf(text);
    assert.ok(at > last, `${name} is on the page, after the newer ones`);
    assert.equal(page.indexOf(text, at + 1), -1, `${name} is on the page once`);
    last = at;
  }
});

test("a new design decision comes after its screen's earlier ones", () => {
  const page = build()["docs/design-decisions.md"];
  for (const section of readdirSync("docs/design-decisions").filter((n) => n !== "README.md")) {
    const folder = `docs/design-decisions/${section}`;
    const head = readFileSync(`${folder}/_section.md`, "utf8").trim();
    let last = page.indexOf(head);
    assert.ok(last >= 0, `${section} is on the page`);
    for (const name of readdirSync(folder)
      .filter((n) => n !== "_section.md")
      .sort()) {
      const at = page.indexOf(readFileSync(`${folder}/${name}`, "utf8").trim());
      assert.ok(at > last, `${section}/${name} follows the earlier decisions`);
      last = at;
    }
  }
});
