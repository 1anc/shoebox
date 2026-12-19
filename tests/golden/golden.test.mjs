// The search golden set (spec SRCH-2). Loads a library into a fresh test
// database, runs every search through the real search function, and checks
// where the expected bookmark lands.
//
// "best" in the searches file is the best place the bookmark has reached so
// far (1 = top). A search fails when its bookmark lands lower than "best", so
// no change can make a golden search worse. "best": null means search can't
// find it yet: it shows as "todo" and doesn't fail.
//
// Two sets run through this file (README.md):
// - The public set: searches.json over the made-up library in
//   made-up-library.mjs. Runs on every pull request.
// - The owner's private set: GOLDEN_SEARCHES and GOLDEN_LIBRARY point to the
//   private files. In that mode the output shows only search numbers and
//   places, never a search, a title or a link.
//
// When a change makes searches better, record the new places with
//   GOLDEN_UPDATE=1 node --test tests/golden/golden.test.mjs
//
// Needs Postgres (PGHOST, PGPORT, PGUSER, PGPASSWORD), like supabase/tests/run.sh.
// CI runs it through supabase/tests/golden-search.test.mjs.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import { libraryCsv } from "./made-up-library.mjs";

const here = (name) => fileURLToPath(new URL(name, import.meta.url));
const isPrivate = Boolean(process.env.GOLDEN_SEARCHES);
const searchesFile = process.env.GOLDEN_SEARCHES || here("./searches.json");
const searches = JSON.parse(readFileSync(searchesFile, "utf8"));
const library = () =>
  process.env.GOLDEN_LIBRARY ? readFileSync(process.env.GOLDEN_LIBRARY) : libraryCsv();

/** How far down the results the test looks. */
const DEPTH = 50;
const OWNER = "00000000-0000-0000-0000-00000000901d";
const db = `shoebox_golden_${process.pid}`;

function psql(args, input) {
  return execFileSync("psql", ["-v", "ON_ERROR_STOP=1", "-q", "-X", ...args], {
    input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PGOPTIONS: "-c client_min_messages=warning" },
  });
}

const literal = (s) => `'${s.replaceAll("'", "''")}'`;

/** One query that returns, for every search, the expected bookmark's place and the top result. */
export function placesSql(list, depth = DEPTH) {
  const rows = list
    .map((s, i) => `(${i}, ${literal(s.search)}, ${literal(s.expect)})`)
    .join(",\n  ");
  return `
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"${OWNER}"}', false) \\g /dev/null
select coalesce(json_agg(json_build_object('i', g.i, 'place', p.place, 'top', t.title) order by g.i), '[]')
from (values
  ${rows}
) as g(i, search, url)
cross join lateral (
  select min(s.ordinality)::int as place
  from public.search_bookmarks(g.search, ${depth}) with ordinality as s
  where s.url = g.url
) as p
left join lateral (
  select s.title from public.search_bookmarks(g.search, 1) as s
) as t on true;
`;
}

/** How a search is named in the output: its words, or only its number for the private set. */
const label = (s, i) => (isPrivate ? `search #${i + 1}` : `"${s.search}"`);

const reachable =
  spawnSync("psql", ["-X", "-q", "-d", "postgres", "-c", "select 1"], { stdio: "ignore" })
    .status === 0;
// Locally the set is skipped without a database. In CI it must run.
const skip = !reachable && !process.env.CI ? "no Postgres (set PGHOST, PGPORT, PGUSER)" : false;

describe(`Search golden set (SRCH-2)${isPrivate ? ", private" : ""}`, { skip }, () => {
  /** @type {{ i: number, place: number | null, top: string | null }[]} */
  let results = [];

  before(() => {
    execFileSync(here("../../supabase/tests/fresh-db.sh"), [db], { stdio: "inherit" });
    try {
      psql(["-d", db, "-f", here("./load.sql")], library());
      results = JSON.parse(psql(["-At", "-d", db], placesSql(searches)));
    } catch (error) {
      // A database error can quote the private searches or rows, so hide it.
      if (isPrivate) throw new Error("Loading the library or searching failed (details hidden).");
      throw error;
    }
  });

  after(() => {
    spawnSync("psql", ["-X", "-q", "-d", "postgres", "-c", `drop database if exists ${db}`], {
      stdio: "ignore",
    });
    if (!results.length) return;
    const lines = searches.map(
      (s, i) => `${String(results[i].place ?? "-").padStart(3)}  ${label(s, i)}`,
    );
    const top = results.filter((r) => r.place === 1).length;
    console.log(
      `\nGolden set: ${top} of ${searches.length} at the top. Place of the expected bookmark (- = not in the first ${DEPTH}):\n${lines.join("\n")}`,
    );
    if (process.env.GOLDEN_UPDATE) {
      let changed = 0;
      for (const [i, s] of searches.entries()) {
        const place = results[i].place;
        if (place !== null && (s.best === null || place < s.best)) {
          s.best = place;
          changed++;
        }
      }
      writeFileSync(searchesFile, JSON.stringify(searches, null, 2) + "\n");
      console.log(`Recorded ${changed} better places.`);
    }
  });

  for (const [i, s] of searches.entries()) {
    const short = s.title.length > 60 ? `${s.title.slice(0, 59)}…` : s.title;
    const name = isPrivate ? label(s, i) : `${label(s, i)} finds "${short}"`;
    // Not found yet: shown as "todo" and in the summary, never a failure.
    const todo = s.best === null ? "search can't find it yet" : false;
    test(name, { todo }, () => {
      const { place, top } = results[i];
      if (todo) return;
      const now = place === null ? `not in the first ${DEPTH}` : `at place ${place}`;
      assert.ok(
        place !== null && place <= s.best,
        isPrivate
          ? `Got worse: was at place ${s.best}, now ${now}.`
          : `Got worse: the expected bookmark used to be at place ${s.best}, now ${now}. Top result now: "${top}".`,
      );
    });
  }
});
