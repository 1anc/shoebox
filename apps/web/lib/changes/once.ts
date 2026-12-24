import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@shoebox/db";

/**
 * Makes sure a change the app sends is made at most once (Issue #168). The
 * app gives each change its own id; the database writes down which ids have
 * arrived (`sent_changes`). So the app can safely send a change again when no
 * answer came, or call it off for good.
 */

type Db = SupabaseClient<Database>;

/** What the app sends along with a change. */
export type ChangeTag = {
  /** Made once per change, and the same when it is sent again. */
  id: string;
  /** How long ago the owner made the change, in ms. */
  age: number;
};

/** What a change is about, to tell whether a newer one has replaced it. */
export type About = { field: string; subjects: string[] };

export type ChangeState = "go" | "running" | "stuck" | "done" | "called_off" | "newer";

/**
 * - `answered`: the change's own answer, from now or from the first time.
 * - `running`: an earlier copy is still being made; ask again shortly.
 * - `stuck`: an earlier copy was cut off, so it may or may not be made.
 * - `called_off`: the app gave up on it earlier, so it wasn't made.
 * - `newer`: the same thing was changed again since, so it wasn't made.
 * - `unreachable`: the database didn't answer. Safe to send again.
 */
export type Sent<T> =
  | { state: "answered"; result: T }
  | { state: "running" | "stuck" | "called_off" | "newer" | "unreachable" };

/** Where the ids are written down: the database, or memory in the browser tests. */
export type Ledger = {
  begin(tag: ChangeTag, about: About): Promise<{ state: ChangeState; result: unknown } | null>;
  finish(id: string, result: unknown): Promise<boolean>;
  settle(id: string): Promise<{ state: ChangeState; result: unknown } | null>;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isChangeId = (id: unknown): id is string => typeof id === "string" && UUID.test(id);

/** Runs `make` unless this change has already been made, called off or replaced. */
export async function once<T>(
  ledger: Ledger,
  tag: ChangeTag,
  about: About,
  make: () => Promise<T>,
): Promise<Sent<T>> {
  const begun = await ledger.begin(tag, about);
  if (!begun) return { state: "unreachable" };
  if (begun.state === "done") return { state: "answered", result: begun.result as T };
  if (begun.state !== "go") return { state: begun.state };
  const result = await make();
  // The change is made. If writing that down fails, try once more: otherwise
  // the app could only say that it doesn't know.
  if (!(await ledger.finish(tag.id, result))) await ledger.finish(tag.id, result);
  return { state: "answered", result };
}

export function databaseLedger(supabase: Db): Ledger {
  return {
    async begin(tag, about) {
      const { data, error } = await supabase.rpc("begin_change", {
        change: tag.id,
        change_field: about.field,
        change_subjects: about.subjects,
        age_ms: Math.max(0, Math.round(tag.age)),
      });
      if (error) console.error("Couldn't begin a change", error.message);
      return stateOf(data);
    },
    async finish(id, result) {
      const { error } = await supabase.rpc("finish_change", {
        change: id,
        outcome: result as Json,
      });
      if (error) console.error("Couldn't finish a change", error.message);
      return !error;
    },
    async settle(id) {
      const { data, error } = await supabase.rpc("settle_change", { change: id });
      if (error) console.error("Couldn't settle a change", error.message);
      return stateOf(data);
    },
  };
}

function stateOf(rows: { state: string; result: Json }[] | null) {
  const row = rows?.[0];
  return row ? { state: row.state as ChangeState, result: row.result as unknown } : null;
}

/** The same rules in memory, for the browser tests, which have no database. */
export function memoryLedger(now: () => number = Date.now): Ledger {
  type Row = About & { status: "running" | "done" | "called_off"; madeAt: number; result: unknown };
  const rows = new Map<string, Row>();
  return {
    async begin(tag, about) {
      const had = rows.get(tag.id);
      if (had) return { state: had.status, result: had.result };
      const madeAt = now() - Math.max(0, tag.age);
      const newer = [...rows.values()].some(
        (r) =>
          r.status !== "called_off" &&
          (r.result as { ok?: boolean } | null)?.ok !== false &&
          r.madeAt > madeAt &&
          r.field === about.field &&
          r.subjects.some((s) => about.subjects.includes(s)),
      );
      const status = newer ? "called_off" : "running";
      rows.set(tag.id, { ...about, status, madeAt, result: null });
      return { state: newer ? "newer" : "go", result: null };
    },
    async finish(id, result) {
      const row = rows.get(id);
      if (row?.status === "running") rows.set(id, { ...row, status: "done", result });
      return true;
    },
    async settle(id) {
      const had = rows.get(id);
      if (had) return { state: had.status, result: had.result };
      rows.set(id, { field: "", subjects: [], status: "called_off", madeAt: now(), result: null });
      return { state: "called_off", result: null };
    },
  };
}
