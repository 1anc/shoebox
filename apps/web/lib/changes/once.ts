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
  /**
   * Which browser or app it comes from (a random id), and when it was made by
   * that one's clock. Tells which of two changes from the same one is newer,
   * however long each request was under way.
   */
  source: string;
  madeAt: number;
  /** Who was signed in when it was made. Empty: not known. */
  owner: string;
};

/** What a change is about, to tell whether a newer one has replaced it. */
export type About = { field: string; subjects: string[] };

export type ChangeState =
  "go" | "running" | "stuck" | "done" | "called_off" | "newer" | "other_person";

/**
 * - `answered`: the change's own answer, from now or from the first time.
 * - `running`: an earlier copy, or another change to the same thing, is still
 *   being made; ask again shortly.
 * - `stuck`: an earlier copy was cut off, so it may or may not be made.
 * - `called_off`: the app gave up on it earlier, so it wasn't made.
 * - `newer`: the same thing was changed again since, so it wasn't made.
 * - `other_person`: someone else is signed in now, so it wasn't made.
 * - `unreachable`: the database didn't answer. Safe to send again.
 */
export type Sent<T> =
  | {
      state: "answered";
      result: T;
      /** How many of its bookmarks, tags or categories were changed again since, and left alone. */
      left?: number;
    }
  | { state: "running" | "stuck" | "called_off" | "newer" | "other_person" | "unreachable" };

/** Where the ids are written down: the database, or memory in the browser tests. */
export type Ledger = {
  /** `skip`: the subjects that were changed again since, when that isn't all of them. */
  begin(tag: ChangeTag, about: About): Promise<(Status & { skip: string[] }) | null>;
  /** Null: it broke off, so nobody can say whether it was made. */
  finish(id: string, result: unknown): Promise<boolean>;
  settle(id: string, owner: string): Promise<Status | null>;
  /** What came of a change, without calling it off: `state` null when it never arrived. */
  look(id: string): Promise<{ state: ChangeState | null; result: unknown } | null>;
};
type Status = { state: ChangeState; result: unknown };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isChangeId = (id: unknown): id is string => typeof id === "string" && UUID.test(id);
/** A person's id, or empty when the app doesn't know who is signed in. */
export const isOwner = (owner: unknown): owner is string => owner === "" || isChangeId(owner);
/** What the app sent along with a change, or null when that isn't right. */
export function readTag(tag: unknown): ChangeTag | null {
  const { id, age, source, madeAt, owner } = (tag ?? {}) as Partial<Record<string, unknown>>;
  if (!isChangeId(id) || !isOwner(owner) || !isOwner(source)) return null;
  if (!Number.isFinite(age) || !Number.isFinite(madeAt)) return null;
  return { id, age: age as number, source, madeAt: madeAt as number, owner };
}

/**
 * Runs `make` unless this change has already been made, called off or
 * replaced. `make` gets the subjects to leave alone, which were changed again since.
 */
export async function once<T>(
  ledger: Ledger,
  tag: ChangeTag,
  about: About,
  make: (skip: string[]) => Promise<T>,
): Promise<Sent<T>> {
  const begun = await ledger.begin(tag, about);
  if (!begun) return { state: "unreachable" };
  if (begun.state === "done") return { state: "answered", result: begun.result as T };
  if (begun.state !== "go") return { state: begun.state };
  let result: T;
  try {
    result = await make(begun.skip);
  } catch (error) {
    console.error("A change broke off", error);
    await ledger.finish(tag.id, null);
    return { state: "stuck" };
  }
  // The change is made. If writing that down fails, try once more: otherwise
  // the app could only say that it doesn't know.
  if (!(await ledger.finish(tag.id, result))) await ledger.finish(tag.id, result);
  const left = begun.skip.length;
  return { state: "answered", result, ...(left ? { left } : {}) };
}

export function databaseLedger(supabase: Db): Ledger {
  return {
    async begin(tag, about) {
      const { data, error } = await supabase.rpc("begin_change", {
        change: tag.id,
        change_field: about.field,
        change_subjects: about.subjects,
        age_ms: Math.max(0, Math.round(tag.age)),
        from_source: tag.source,
        from_source_at: Math.round(tag.madeAt),
        ...(tag.owner ? { made_by: tag.owner } : {}),
      });
      if (error) console.error("Couldn't begin a change", error.message);
      const status = stateOf(data);
      return status && { ...status, skip: data?.[0]?.skip ?? [] };
    },
    async finish(id, result) {
      const { error } = await supabase.rpc("finish_change", {
        change: id,
        outcome: result as Json,
      });
      if (error) console.error("Couldn't finish a change", error.message);
      return !error;
    },
    async settle(id, owner) {
      const { data, error } = await supabase.rpc("settle_change", {
        change: id,
        ...(owner ? { made_by: owner } : {}),
      });
      if (error) console.error("Couldn't settle a change", error.message);
      return stateOf(data);
    },
    async look(id) {
      const { data, error } = await supabase
        .from("sent_changes")
        .select("status, result")
        .eq("id", id)
        .maybeSingle();
      if (error) return null;
      const { status = null, result = null } = data ?? {};
      return { state: (status === "unsure" ? "stuck" : status) as ChangeState | null, result };
    },
  };
}

function stateOf(rows: { state: string; result: Json }[] | null) {
  const row = rows?.[0];
  return row ? { state: row.state as ChangeState, result: row.result as unknown } : null;
}

/** How long a change may be under way before it counts as cut off. */
const STUCK_MS = 90_000;

/** The same rules in memory, for the browser tests, which have no database. */
export function memoryLedger(me = "", now: () => number = Date.now): Ledger {
  type Row = About & {
    status: "running" | "done" | "unsure" | "called_off";
    madeAt: number;
    source: string;
    sourceAt: number;
    started: number;
    result: unknown;
  };
  const rows = new Map<string, Row>();
  const statusOf = ({ status, started, result }: Row): Status => {
    const cutOff = status === "running" && now() - started > STUCK_MS;
    return { state: cutOff || status === "unsure" ? "stuck" : status, result };
  };
  const someoneElse = (owner: string) => owner !== "" && owner !== me;
  return {
    async begin(tag, about) {
      if (someoneElse(tag.owner)) return { state: "other_person", result: null, skip: [] };
      const had = rows.get(tag.id);
      if (had) return { ...statusOf(had), skip: [] };
      const busy = [...rows.values()].some(
        (r) =>
          statusOf(r).state === "running" &&
          r.field === about.field &&
          r.subjects.some((s) => about.subjects.includes(s)),
      );
      if (busy) return { state: "running", result: null, skip: [] };
      const madeAt = now() - Math.max(0, tag.age);
      const newer = [...rows.values()].filter(
        (r) =>
          r.status !== "called_off" &&
          !(r.result as { error?: string } | null)?.error &&
          (r.source && r.source === tag.source ? r.sourceAt > tag.madeAt : r.madeAt > madeAt) &&
          r.field === about.field,
      );
      const skip = about.subjects.filter((s) => newer.some((r) => r.subjects.includes(s)));
      const replaced = skip.length > 0 && skip.length === about.subjects.length;
      rows.set(tag.id, {
        field: about.field,
        subjects: about.subjects.filter((s) => !skip.includes(s)),
        status: replaced ? "called_off" : "running",
        madeAt,
        source: tag.source,
        sourceAt: tag.madeAt,
        started: now(),
        result: null,
      });
      return { state: replaced ? "newer" : "go", result: null, skip };
    },
    async finish(id, result) {
      const row = rows.get(id);
      if (row?.status === "running")
        rows.set(id, { ...row, status: result === null ? "unsure" : "done", result });
      return true;
    },
    async settle(id, owner) {
      if (someoneElse(owner)) return { state: "other_person", result: null };
      const had = rows.get(id);
      if (had) return statusOf(had);
      rows.set(id, {
        field: "",
        subjects: [],
        status: "called_off",
        madeAt: now(),
        source: "",
        sourceAt: 0,
        started: now(),
        result: null,
      });
      return { state: "called_off", result: null };
    },
    async look(id) {
      const had = rows.get(id);
      return had ? statusOf(had) : { state: null, result: null };
    },
  };
}
