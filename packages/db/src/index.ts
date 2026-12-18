/**
 * The database's shape, generated from the migrations (architecture
 * pattern 4). Import types from here, never write them by hand.
 */
import type { Database } from "./database";

export type { Database, Json } from "./database";

type PublicSchema = Database["public"];

/** A row of a table, as read from the database. */
export type Row<T extends keyof PublicSchema["Tables"]> = PublicSchema["Tables"][T]["Row"];

/** One of the fixed lists (database enums), such as "bookmark_type". */
export type Enum<T extends keyof PublicSchema["Enums"]> = PublicSchema["Enums"][T];
