/**
 * The one way background workers touch user data (architecture pattern 10).
 * Workers hold the admin key, which skips Row Level Security, so every
 * query they make goes through here and is limited to one owner's rows.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database";

export type AdminClient = SupabaseClient<Database>;

type Tables = Database["public"]["Tables"];
type Functions = Database["public"]["Functions"];
/** Database functions that take the owner as an argument and check it themselves. */
export type OwnedFunction = {
  [F in keyof Functions]: Functions[F]["Args"] extends { owner: string } ? F : never;
}[keyof Functions];
/** Tables that hold one person's data (all of them, for now). */
export type OwnedTable = {
  [T in keyof Tables]: Tables[T]["Row"] extends { owner_id: string } ? T : never;
}[keyof Tables];

export function asOwner(admin: AdminClient, ownerId: string) {
  if (!ownerId) throw new Error("asOwner needs an owner");
  return {
    ownerId,
    /** Reads rows of this owner only. */
    select<T extends OwnedTable>(table: T, columns: string) {
      return admin
        .from(table)
        .select(columns)
        .eq("owner_id" as never, ownerId as never);
    },
    /** Changes rows of this owner only; add more filters (such as the id) to the result. */
    update<T extends OwnedTable>(table: T, patch: Tables[T]["Update"]) {
      // A change can never move a row to another owner.
      const rest: Record<string, unknown> = { ...patch };
      delete rest.owner_id;
      return admin
        .from(table)
        .update(rest as never)
        .eq("owner_id" as never, ownerId as never);
    },
    /**
     * Runs a database function that works on one owner's rows, always for
     * this owner. Such functions refuse rows of anyone else.
     */
    rpc<F extends OwnedFunction>(fn: F, args: Omit<Functions[F]["Args"], "owner">) {
      return admin.rpc(fn, { ...args, owner: ownerId } as never);
    },
    /** Adds rows that always belong to this owner. */
    insert<T extends OwnedTable>(table: T, row: Omit<Tables[T]["Insert"], "owner_id">) {
      return admin.from(table).insert({ ...row, owner_id: ownerId } as never);
    },
    /** Adds several rows at once, all belonging to this owner. */
    insertMany<T extends OwnedTable>(table: T, rows: Omit<Tables[T]["Insert"], "owner_id">[]) {
      return admin.from(table).insert(rows.map((row) => ({ ...row, owner_id: ownerId })) as never);
    },
  };
}
