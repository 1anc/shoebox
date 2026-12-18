/**
 * The import_batch job (spec 8.0 rule 11): turns the next rows of an
 * uploaded import into bookmarks, in the database, through the
 * owner-scoped helper. While rows are left, it queues itself again, so a
 * big import runs in small steps and can stop and carry on safely.
 */
import type { asOwner } from "@shoebox/db/as-owner";

type OwnerDb = ReturnType<typeof asOwner>;

/** Rows per step. A whole library of about 9,000 took about 3 seconds in tests. */
export const IMPORT_BATCH_ROWS = 1000;

export async function importBatchJob(db: OwnerDb, importId: string): Promise<void> {
  if (!importId) throw new Error("The job has no import");
  const { data: waiting, error } = await db.rpc("import_raindrop_batch", {
    target_import: importId,
    max_rows: IMPORT_BATCH_ROWS,
  });
  if (error) throw new Error(`Couldn't import the next rows: ${error.message}`);
  if (waiting > 0) {
    const next = await db.insert("jobs", {
      type: "import_batch",
      payload: { import_id: importId },
    });
    if (next.error) throw new Error(`Couldn't queue the next rows: ${next.error.message}`);
  }
}
