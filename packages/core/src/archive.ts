/**
 * The archive module (architecture: modules): saved copies of pages
 * (spec 8.3). The `snapshots` table is the batch's to-do list: the GitHub
 * Actions run (jobs/snapshots) claims rows, makes each copy and records the
 * result here. Other modules use only these functions, never the table.
 */
import type { AdminClient, asOwner } from "@shoebox/db/as-owner";
import type { Row } from "@shoebox/db";

export type Snapshot = Row<"snapshots">;
type OwnerDb = ReturnType<typeof asOwner>;
/** A database client of the same shape, acting as the signed-in person. */
type PersonDb = AdminClient;

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/**
 * Waits before each retry of a failed copy. The batch runs every few hours,
 * so quick retries would only wait for the next run anyway. After the last
 * one the copy is marked failed.
 */
export const snapshotRetryDelays = [4 * HOUR, DAY, 3 * DAY];

/** What one try at a copy came to. */
export type SnapshotOutcome =
  | { ok: true; storageKey: string; size: number; checksum: string; capturedAt: Date }
  | {
      ok: false;
      /** Plain words, shown in Settings › Background work. Never page text. */
      error: string;
      /** True when trying again can't help, such as a site that blocks cloud servers. */
      final?: boolean;
    };

/** The change to a snapshot row after a try. `attempts` counts tries so far. */
export function snapshotUpdate(
  outcome: SnapshotOutcome,
  attempts: number,
  now: Date,
): Partial<Snapshot> {
  if (outcome.ok) {
    return {
      status: "done",
      storage_key: outcome.storageKey,
      size: outcome.size,
      checksum: outcome.checksum,
      captured_at: outcome.capturedAt.toISOString(),
      error: null,
    };
  }
  const error = outcome.error.slice(0, 500);
  const delay = outcome.final ? undefined : snapshotRetryDelays[attempts - 1];
  if (delay === undefined) return { status: "failed", error };
  return { status: "waiting", error, run_after: new Date(now.getTime() + delay).toISOString() };
}

/**
 * Claims up to `max` page copies that are due, across every owner. Only the
 * batch job calls this (with the admin key); every later read or change goes
 * through the owner-scoped helper (architecture pattern 10).
 */
export async function claimSnapshots(admin: AdminClient, max: number): Promise<Snapshot[]> {
  const { data, error } = await admin.rpc("claim_snapshots", { max_pages: max });
  if (error) throw new Error(`Couldn't claim snapshots: ${error.message}`);
  return data;
}

/** The link to copy, or null when the bookmark has gone to Trash since. */
export async function snapshotLink(db: OwnerDb, snapshot: Snapshot): Promise<string | null> {
  const { data, error } = await db
    .select("bookmarks", "url, deleted_at")
    .eq("id", snapshot.bookmark_id)
    .maybeSingle<{ url: string; deleted_at: string | null }>();
  if (error) throw new Error(`Couldn't read the bookmark: ${error.message}`);
  if (!data || data.deleted_at || !data.url) return null;
  return data.url;
}

/** Records how a try went (see snapshotUpdate). */
export async function recordSnapshot(
  db: OwnerDb,
  snapshot: Snapshot,
  outcome: SnapshotOutcome,
  now = new Date(),
): Promise<void> {
  const { error } = await db
    .update("snapshots", snapshotUpdate(outcome, snapshot.attempts, now))
    .eq("id", snapshot.id);
  if (error) throw new Error(`Couldn't record the snapshot: ${error.message}`);
}

/** What the Saved copy tab shows (spec 6.1). */
export type SavedCopy =
  | { state: "ready"; capturedAt: string; storageKey: string }
  | { state: "coming" }
  | { state: "failed"; error: string }
  | { state: "none" };

/**
 * The page copy of one bookmark, read as the signed-in person: Row Level
 * Security limits `client` to their own copies.
 */
export async function savedCopy(client: PersonDb, bookmarkId: string): Promise<SavedCopy> {
  const { data, error } = await client
    .from("snapshots")
    .select("status, storage_key, captured_at, error")
    .eq("bookmark_id", bookmarkId)
    .eq("kind", "page")
    .maybeSingle();
  if (error) throw new Error(`Couldn't read the saved copy: ${error.message}`);
  if (!data) return { state: "none" };
  if (data.status === "done" && data.storage_key && data.captured_at) {
    return { state: "ready", capturedAt: data.captured_at, storageKey: data.storage_key };
  }
  if (data.status === "failed")
    return { state: "failed", error: data.error ?? "The copy couldn't be made" };
  return { state: "coming" };
}
