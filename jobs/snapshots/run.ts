/**
 * The snapshot batch (spec 8.3), run by .github/workflows/snapshots.yml:
 * claims the page copies that are due, makes each one in a headless browser
 * (capture.ts), stores it in R2 compressed, and records the result.
 *
 * Needs SUPABASE_URL and SUPABASE_SECRET_KEY (the admin key: every read and
 * change after the claim goes through the owner-scoped helper, architecture
 * pattern 10) and the R2 settings read by @shoebox/core/storage.
 * Optional: MAX_PAGES (default 40) and MAX_MINUTES (default 15).
 */
import { createHash } from "node:crypto";
import { appendFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
import { asOwner, type AdminClient } from "@shoebox/db/as-owner";
import {
  claimSnapshots,
  recordSnapshot,
  snapshotLink,
  type Snapshot,
  type SnapshotOutcome,
} from "@shoebox/core/archive";
import { storageFromEnv, storageKey, type FileStore } from "@shoebox/core/storage";
import { captureCopy } from "./capture";

const CLAIM_EACH_ROUND = 5;

async function main(): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secretKey) throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are needed");
  const store = storageFromEnv(process.env);
  if (!store) throw new Error("R2 isn't set up: see docs/snapshots.md");
  const admin: AdminClient = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const maxPages = Number(process.env.MAX_PAGES || 40);
  const stopAt = Date.now() + Number(process.env.MAX_MINUTES || 15) * 60_000;

  const browser = await chromium.launch();
  const results: { host: string; outcome: SnapshotOutcome }[] = [];
  try {
    while (results.length < maxPages && Date.now() < stopAt) {
      const claimed = await claimSnapshots(
        admin,
        Math.min(CLAIM_EACH_ROUND, maxPages - results.length),
      );
      if (!claimed.length) break;
      for (const snapshot of claimed) {
        const db = asOwner(admin, snapshot.owner_id);
        const link = await snapshotLink(db, snapshot);
        const outcome = link
          ? await copyOne(browser, store, snapshot, link)
          : { ok: false as const, error: "The bookmark is in Trash", final: true };
        await recordSnapshot(db, snapshot, outcome);
        results.push({ host: link ? new URL(link).hostname : "(in Trash)", outcome });
        // Logs keep links and error messages, never page text (pattern 12).
        console.log(
          `${outcome.ok ? "saved" : "failed"} ${link ?? snapshot.bookmark_id}${outcome.ok ? "" : `: ${outcome.error}`}`,
        );
      }
    }
  } finally {
    await browser.close();
  }
  report(results);
}

async function copyOne(
  browser: Parameters<typeof captureCopy>[0],
  store: FileStore,
  snapshot: Snapshot,
  link: string,
): Promise<SnapshotOutcome> {
  const copy = await captureCopy(browser, link);
  if (!copy.ok) return copy;
  const file = gzipSync(Buffer.from(copy.html, "utf8"));
  const key = storageKey(
    snapshot.owner_id,
    "snapshots",
    snapshot.bookmark_id,
    `${snapshot.id}.html`,
  );
  await store.put(key, file, "text/html; charset=utf-8", { contentEncoding: "gzip" });
  return {
    ok: true,
    storageKey: key,
    size: file.length,
    checksum: createHash("sha256").update(file).digest("hex"),
    capturedAt: new Date(),
  };
}

/** A short summary on the workflow run's page: counts and reasons, no page text. */
function report(results: { host: string; outcome: SnapshotOutcome }[]): void {
  const saved = results.filter((r) => r.outcome.ok).length;
  const lines = [`Saved ${saved} of ${results.length} page copies.`, ""];
  const failed = results.filter((r) => !r.outcome.ok);
  if (failed.length) {
    lines.push("| Site | Why |", "|---|---|");
    for (const { host, outcome } of failed)
      if (!outcome.ok) lines.push(`| ${host} | ${outcome.error} |`);
  }
  console.log(lines.join("\n"));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}

await main();
