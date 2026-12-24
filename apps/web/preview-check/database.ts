import { execFileSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";

/**
 * Which database the preview check uses. Normally that is a temporary one on
 * the run's own machine, made from this branch's migrations and thrown away
 * afterwards, so runs never wait for each other. The shared STAGING project is
 * the other choice (preview-check.yml, "database"). Never live: any other
 * address is refused.
 */
const STAGING_URL = "https://syoxeiavgbusdtgttuqy.supabase.co";
const TEMPORARY_URL = "http://127.0.0.1:54321";

/** Signed in as nobody unless headers say otherwise; `admin()` in test-user.ts uses it as is. */
export function connect(headers: Record<string, string> = {}) {
  const url = process.env.TEST_DATABASE_URL;
  const key = process.env.TEST_DATABASE_KEY;
  if (url !== STAGING_URL && url !== TEMPORARY_URL) {
    throw new Error("TEST_DATABASE_URL must be the staging project or the temporary database");
  }
  if (!key) throw new Error("TEST_DATABASE_KEY is not set");
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers },
  });
}

/**
 * Refreshes the statistics Postgres plans queries with, after adding a lot of
 * rows. Staging does this by itself within a minute or so and keeps its rows
 * between runs; a temporary database starts empty on every run.
 */
export function refreshStatistics(): void {
  if (process.env.TEST_DATABASE_URL !== TEMPORARY_URL) return;
  const address = process.env.TEST_DATABASE_POSTGRES;
  if (!address) throw new Error("TEST_DATABASE_POSTGRES is not set");
  execFileSync(
    "psql",
    [address, "-q", "-c", "analyze public.bookmarks, public.bookmark_categories"],
    { stdio: "inherit" },
  );
}
