/**
 * A tiny in-memory stand-in for the owner-scoped helper (asOwner), enough
 * for job tests: select with eq/is/order/limit/maybeSingle, insert, and
 * update with eq filters. "bookmarks(title)" in a column list joins the
 * bookmark, like Supabase does.
 */
import type { asOwner } from "@shoebox/db/as-owner";

type RowData = Record<string, unknown>;
export type Tables = Record<string, RowData[]>;

class Query {
  private filters: ((row: RowData) => boolean)[] = [];
  private sort?: { column: string; ascending: boolean };
  private max?: number;
  private single = false;

  constructor(
    private tables: Tables,
    private table: string,
    private columns: string,
    private patch?: RowData,
  ) {}

  eq(column: string, value: unknown) {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  is(column: string, value: unknown) {
    this.filters.push((row) => (row[column] ?? null) === value);
    return this;
  }
  order(column: string, options: { ascending: boolean }) {
    this.sort = { column, ...options };
    return this;
  }
  limit(n: number) {
    this.max = n;
    return this;
  }
  select(columns: string) {
    this.columns = columns;
    return this;
  }
  maybeSingle() {
    this.single = true;
    return this;
  }

  private run() {
    let rows = (this.tables[this.table] ?? []).filter((row) => this.filters.every((f) => f(row)));
    if (this.patch) for (const row of rows) Object.assign(row, this.patch);
    if (this.sort) {
      const { column, ascending } = this.sort;
      rows = [...rows].sort(
        (a, b) => (String(a[column]) < String(b[column]) ? -1 : 1) * (ascending ? 1 : -1),
      );
    }
    if (this.max !== undefined) rows = rows.slice(0, this.max);
    const joined = rows.map((row) =>
      this.columns.includes("bookmarks(title)")
        ? {
            ...row,
            bookmarks: this.tables.bookmarks?.find((b) => b.id === row.bookmark_id) ?? null,
          }
        : row,
    );
    return { data: this.single ? (joined[0] ?? null) : joined, error: null };
  }

  then<A, B>(
    done?: ((value: ReturnType<Query["run"]>) => A) | null,
    failed?: ((reason: unknown) => B) | null,
  ) {
    return Promise.resolve(this.run()).then(done, failed);
  }
}

export function fakeOwnerDb(tables: Tables, unique?: (table: string, row: RowData) => boolean) {
  const db = {
    ownerId: "owner",
    select: (table: string, columns: string) => new Query(tables, table, columns),
    update: (table: string, patch: RowData) => new Query(tables, table, "*", patch),
    // Like asOwner: insert takes one row (it spreads it, so an array turns
    // into columns named "0", "1"… and the database refuses it, bug #71);
    // insertMany takes a list.
    insert: async (table: string, row: RowData) => {
      if (Array.isArray(row)) {
        return {
          data: null,
          error: { code: "PGRST204", message: `Could not find the '0' column of '${table}'` },
        };
      }
      return save(table, [row]);
    },
    insertMany: async (table: string, rows: RowData[]) => save(table, rows),
  };
  async function save(table: string, rows: RowData[]) {
    if (rows.some((r) => unique?.(table, r))) {
      return { data: null, error: { code: "23505", message: "duplicate" } };
    }
    (tables[table] ??= []).push(
      ...rows.map((r) => ({ id: `${table}-${tables[table]?.length ?? 0}`, ...r })),
    );
    return { data: null, error: null };
  }
  return db as unknown as ReturnType<typeof asOwner>;
}
