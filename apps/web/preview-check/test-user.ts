import { createClient } from "@supabase/supabase-js";

/**
 * The preview check's own account in the STAGING project. It never touches
 * live: the workflow only has the staging secret key, and this file refuses
 * any other project.
 */
export const TEST_EMAIL = "preview-check@shoebox.invalid";
/**
 * A second account that keeps a library as big as the owner's between runs
 * (big-library.check.ts). Making and deleting ~19,000 rows on every run kept
 * the free staging database busy while the next checks ran (Issue #60).
 */
export const BIG_EMAIL = "preview-check-big@shoebox.invalid";
const STAGING_URL = "https://syoxeiavgbusdtgttuqy.supabase.co";

/** Whether this run checks a Vercel preview, not the app on GitHub's own machine. */
/**
 * How long a "reload until the change shows" loop keeps trying. On GitHub's
 * machine a reload takes about 3 s, and free staging sometimes pauses every
 * query for up to 8 s (Issue #60), which fails a load. This leaves room for
 * one pause. A change that never lands still fails the check.
 */
export const RELOAD_RETRY_MS = 30_000;

export function onVercel(): boolean {
  return new URL(process.env.PREVIEW_URL ?? "http://localhost").hostname.endsWith(".vercel.app");
}

export function admin() {
  const key = process.env.STAGING_SECRET_KEY;
  if (!key) throw new Error("STAGING_SECRET_KEY is not set");
  return createClient(STAGING_URL, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Makes sure the test user exists and has no bookmarks, categories or AI count left from an earlier run. */
export async function resetTestUser(): Promise<string> {
  const id = await testUserId(TEST_EMAIL);
  await clearTestUser(id);
  // Test runs get the stand-in AI (apps/web/lib/jobs/stand-in-ai.ts), so they
  // don't use up the real AI's daily allowance (decided 2026-12-21). Only the
  // one step that checks real suggestions switches it off with useRealAi().
  await setAiMark(id, "stand-in");
  return id;
}

/** The id of a test account in staging, made the first time it's asked for. */
export async function testUserId(email: string): Promise<string> {
  const db = admin();
  const { data: list, error } = await db.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw new Error(`Couldn't list users: ${error.message}`);
  let user = list.users.find((u) => u.email === email);
  if (!user) {
    const created = await db.auth.admin.createUser({ email, email_confirm: true });
    if (created.error) throw new Error(`Couldn't create the test user: ${created.error.message}`);
    user = created.data.user;
  }
  return user.id;
}

/** Removes every bookmark, category and the AI count of a test account. */
export async function clearTestUser(id: string): Promise<void> {
  const db = admin();
  await settleJobs(db, id);
  // Test data only, in staging: removed for good so runs start the same way.
  for (const table of [
    "jobs",
    "activity_events",
    "bookmark_categories",
    "bookmark_tags",
    "bookmarks",
    "categories",
    "imports",
    "tags",
    // Today's AI count, or the test user's daily AI budget runs out after a
    // day of preview checks and suggestions stop (seen 2026-12-19).
    "ai_usage",
  ] as const) {
    let removed = await db.from(table).delete().eq("owner_id", id);
    // Staging sometimes pauses for a few seconds (Issue #60); one more try.
    if (removed.error?.message.includes("statement timeout")) {
      removed = await db.from(table).delete().eq("owner_id", id);
    }
    if (removed.error) throw new Error(`Couldn't clear ${table}: ${removed.error.message}`);
  }
}

/** How long a worker may still be busy with a job it already claimed. */
const JOB_WAIT_MS = 60_000;

/**
 * Lets the background work of the check before finish first (Issue #136).
 * On the check's own machine the app runs every job in the same server, so a
 * job claimed during one check could still be running when the next check
 * clears the account: the clearing then waited on that job's rows (and timed
 * out), and the job wrote into the next check's fresh data. So: take away
 * the jobs nobody has started, then wait until the started ones are done.
 */
async function settleJobs(db: ReturnType<typeof admin>, id: string): Promise<void> {
  const until = Date.now() + JOB_WAIT_MS;
  for (;;) {
    // Removed each round, as a finishing job can queue the next one.
    const queued = await db.from("jobs").delete().eq("owner_id", id).eq("status", "queued");
    if (queued.error) throw new Error(`Couldn't clear queued jobs: ${queued.error.message}`);
    const { count, error } = await db
      .from("jobs")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", id)
      .eq("status", "running");
    if (error) throw new Error(`Couldn't read running jobs: ${error.message}`);
    if (!count) return;
    if (Date.now() > until) {
      // A worker that stopped mid-job leaves it "running" for good: go on.
      console.log(
        `${count} background job(s) still running after ${JOB_WAIT_MS / 1000} s; clearing anyway`,
      );
      return;
    }
    await new Promise((done) => setTimeout(done, 500));
  }
}

/**
 * Lets the test user's next AI jobs go to the real AI, for the one step that
 * checks it. Only Vercel previews have the AI key, so elsewhere the stand-in
 * keeps answering. Returns whether the real AI is on.
 */
export async function useRealAi(ownerId: string): Promise<boolean> {
  if (!onVercel()) return false;
  await setAiMark(ownerId, null);
  return true;
}

async function setAiMark(ownerId: string, ai: "stand-in" | null): Promise<void> {
  const { error } = await admin().auth.admin.updateUserById(ownerId, { app_metadata: { ai } });
  if (error) throw new Error(`Couldn't set the test user's AI mark: ${error.message}`);
}

/** A one-time sign-in address for a test account (the main one unless named), made without sending an email. */
export async function signInPath(email = TEST_EMAIL): Promise<string> {
  const { data, error } = await admin().auth.admin.generateLink({ type: "magiclink", email });
  if (error) throw new Error(`Couldn't make a sign-in link: ${error.message}`);
  return `/auth/confirm?token_hash=${data.properties.hashed_token}&type=email`;
}

/** Adds categories for the test user straight into staging, parents first. */
export async function seedCategories(
  ownerId: string,
  categories: { id: string; name: string; parent_id: string | null; icon?: string }[],
): Promise<void> {
  const { error } = await admin()
    .from("categories")
    .insert(categories.map((c) => ({ ...c, owner_id: ownerId })));
  if (error) throw new Error(`Couldn't add test categories: ${error.message}`);
}

/** Adds bookmarks (and their category links) for the test user straight into staging (no background details needed). */
export async function seedBookmarks(
  ownerId: string,
  bookmarks: {
    id: string;
    url: string;
    title: string;
    type?: "article" | "video" | "reddit" | "note" | "other";
    site_name?: string;
    note?: string;
    description?: string;
    saved_at?: string;
    is_favorite?: boolean;
    last_opened_at?: string;
    categories?: string[];
  }[],
): Promise<void> {
  const db = admin();
  const { error } = await db.from("bookmarks").insert(
    bookmarks.map((b) => ({
      id: b.id,
      url: b.url,
      original_url: b.url,
      title: b.title,
      type: b.type ?? ("article" as const),
      site_name: b.site_name ?? new URL(b.url).hostname.replace(/^www\./, ""),
      ...(b.saved_at ? { saved_at: b.saved_at } : {}),
      note: b.note ?? "",
      description: b.description ?? "",
      is_favorite: b.is_favorite ?? false,
      last_opened_at: b.last_opened_at ?? null,
      normalized_url: b.url.replace(/^https?:\/\/(www\.)?/, ""),
      saved_via: "web" as const,
      processing_state: "done" as const,
      owner_id: ownerId,
    })),
  );
  if (error) throw new Error(`Couldn't add test bookmarks: ${error.message}`);
  const links = bookmarks.flatMap((b) =>
    (b.categories ?? []).map((category_id) => ({
      bookmark_id: b.id,
      category_id,
      owner_id: ownerId,
    })),
  );
  if (!links.length) return;
  const linked = await db.from("bookmark_categories").insert(links);
  if (linked.error) throw new Error(`Couldn't add test links: ${linked.error.message}`);
}

/**
 * What staging recorded for the test user's bookmark with this title: its
 * open count, when it was last opened, and its events (Issue #16).
 */
export async function bookmarkActivity(ownerId: string, titleLike: string) {
  const db = admin();
  const { data: b, error } = await db
    .from("bookmarks")
    .select("id, open_count, last_opened_at, saved_at")
    .eq("owner_id", ownerId)
    .ilike("title", titleLike)
    .single();
  if (error) throw new Error(`Couldn't read the bookmark: ${error.message}`);
  const events = await db
    .from("activity_events")
    .select("event, device, at")
    .eq("bookmark_id", b.id)
    .order("at");
  if (events.error) throw new Error(`Couldn't read its activity: ${events.error.message}`);
  return { ...b, events: events.data };
}

/** Adds rows for the test user straight into staging (AI suggestions, for example). */
export async function seedRows(
  ownerId: string,
  table: "bookmarks" | "ai_suggestions",
  rows: Record<string, unknown>[],
): Promise<void> {
  const { error } = await admin()
    .from(table)
    .insert(rows.map((r) => ({ ...r, owner_id: ownerId })) as never);
  if (error) throw new Error(`Couldn't add test ${table}: ${error.message}`);
}

/** Reads the test user's rows from staging, to check what a screen did. */
export async function readRows(
  ownerId: string,
  table:
    | "ai_suggestions"
    | "bookmark_categories"
    | "bookmark_tags"
    | "bookmarks"
    | "categories"
    | "jobs"
    | "tags",
) {
  const { data, error } = await admin().from(table).select("*").eq("owner_id", ownerId);
  if (error) throw new Error(`Couldn't read ${table}: ${error.message}`);
  return data as Record<string, unknown>[];
}
