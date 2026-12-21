"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import type { Json } from "@shoebox/db";
import type { PlannedItem, RaindropRow } from "@shoebox/core/import/raindrop";
import { createSupabase } from "@/lib/supabase/server";
import { runDueJobs } from "@/lib/jobs/worker";
import { testServerMood } from "../library/test-library";

/**
 * The import screen's server side (spec 8.0, 8.1). Everything runs as the
 * signed-in person (Row Level Security). The rows are read in the browser,
 * uploaded here, then turned into bookmarks by the job worker.
 */

type Fail = { ok: false; error: string };
const notSetUp: Fail = { ok: false, error: "Importing isn't set up on this copy of Shoebox." };
const testMode = () => process.env.SHOEBOX_TEST_LIBRARY === "1";

/** Dry run: which links and Raindrop ids are already in the library. Writes nothing. */
export async function alreadySaved(
  links: string[],
  raindropIds: string[],
): Promise<{ ok: true; links: string[]; raindropIds: string[] } | Fail> {
  const supabase = await createSupabase();
  if (!supabase) return testMode() ? { ok: true, links: [], raindropIds: [] } : notSetUp;
  const { data, error } = await supabase.rpc("import_already_saved", {
    links,
    raindrop_ids: raindropIds,
  });
  if (error) return { ok: false, error: "Couldn't check the library. Try again." };
  return {
    ok: true,
    links: data.map((r) => r.normalized_url),
    raindropIds: data.flatMap((r) => (r.raindrop_id ? [r.raindrop_id] : [])),
  };
}

/** Starts an import: the row that the uploaded rows hang on. */
export async function startImport(input: {
  source: "raindrop_csv" | "raindrop_html";
  fileName: string;
  rowCount: number;
  plan: NonNullable<Json>;
}): Promise<{ ok: true; id: string } | Fail> {
  const supabase = await createSupabase();
  if (!supabase) return testMode() ? { ok: true, id: "test-import" } : notSetUp;
  const { data, error } = await supabase
    .from("imports")
    .insert({
      source: input.source,
      file_name: input.fileName.slice(0, 200),
      row_count: input.rowCount,
      plan: input.plan ?? {},
    })
    .select("id")
    .single();
  if (error) return { ok: false, error: "Couldn't start the import. Try again." };
  return { ok: true, id: data.id };
}

export type UploadRow = { row: RaindropRow; planned: PlannedItem };

/** Adds one chunk of rows, each with its original row (spec 8.0 rule 7). */
export async function uploadRows(
  importId: string,
  rows: UploadRow[],
): Promise<{ ok: true } | Fail> {
  const supabase = await createSupabase();
  if (!supabase) return testMode() ? { ok: true } : notSetUp;
  const { error } = await supabase.from("import_items").upsert(
    rows.map((r) => ({
      import_id: importId,
      row_number: r.row.row,
      raw_row: r.row as unknown as NonNullable<Json>,
      planned: r.planned as unknown as NonNullable<Json>,
    })),
    // Sending a chunk again (after a dropped connection) changes nothing.
    { onConflict: "import_id,row_number", ignoreDuplicates: true },
  );
  if (error) return { ok: false, error: "Couldn't upload the file. Try again." };
  return { ok: true };
}

/**
 * Hands the import to the background worker once every row has arrived.
 * Nothing is lost if this page is closed afterwards: the job carries on.
 */
export async function queueImport(importId: string): Promise<{ ok: true } | Fail> {
  const supabase = await createSupabase();
  if (!supabase) return testMode() ? { ok: true } : notSetUp;
  const imp = await supabase
    .from("imports")
    .select("row_count, status")
    .eq("id", importId)
    .single();
  if (imp.error) return { ok: false, error: "Couldn't find that import." };
  const { count } = await supabase
    .from("import_items")
    .select("id", { count: "exact", head: true })
    .eq("import_id", importId);
  if (count !== imp.data.row_count) {
    return { ok: false, error: "Not every row arrived. Try the import again." };
  }
  if (imp.data.status === "uploading") {
    const queued = await supabase
      .from("imports")
      .update({ status: "queued" })
      .eq("id", importId)
      .eq("status", "uploading");
    if (queued.error) return { ok: false, error: "Couldn't start the import. Try again." };
    const job = await supabase
      .from("jobs")
      .insert({ type: "import_batch", payload: { import_id: importId } });
    if (job.error) return { ok: false, error: "Couldn't start the import. Try again." };
  }
  kickWorker();
  return { ok: true };
}

/** Runs the worker after the answer has gone back, as saving does (architecture pattern 1). */
function kickWorker() {
  after(async () => {
    await runDueJobs().catch((err: unknown) => console.error("Job worker failed", err));
  });
}

export type ImportProgress = {
  status: "uploading" | "queued" | "running" | "done" | "undone";
  rows: number;
  finished: number;
  result: { imported?: number; merged?: number; skipped?: number; rows?: number };
};

/** How far the import has got. While it runs, also nudges the worker. */
export async function importProgress(importId: string): Promise<ImportProgress | Fail> {
  const supabase = await createSupabase();
  if (!supabase) {
    if (!testMode()) return notSetUp;
    return {
      status: "done",
      rows: 19,
      finished: 19,
      result: { imported: 17, merged: 2, skipped: 0, rows: 19 },
    };
  }
  const imp = await supabase
    .from("imports")
    .select("status, row_count, result")
    .eq("id", importId)
    .single();
  if (imp.error) return { ok: false, error: "Couldn't find that import." };
  const { count } = await supabase
    .from("import_items")
    .select("id", { count: "exact", head: true })
    .eq("import_id", importId)
    .not("outcome", "is", null);
  if (imp.data.status === "queued" || imp.data.status === "running") kickWorker();
  if (imp.data.status === "done") revalidatePath("/", "layout");
  return {
    status: imp.data.status,
    rows: imp.data.row_count,
    finished: count ?? 0,
    result: (imp.data.result ?? {}) as ImportProgress["result"],
  };
}

export type ImportCheck = {
  /** Bookmarks per category path after the import (spec 8.0 rule 5). */
  categoryCounts: Record<string, number>;
  /** 20 random imported items next to their original row (spec 8.0 rule 6). */
  sample: {
    row: number;
    raw: Pick<RaindropRow, "title" | "url" | "folder" | "created">;
    outcome: string;
    bookmark: { title: string; url: string; saved_at: string } | null;
  }[];
};

export async function importCheck(importId: string): Promise<ImportCheck | Fail> {
  const supabase = await createSupabase();
  if (!supabase) {
    if (!testMode()) return notSetUp;
    // Browser tests can make the check fail, as staging sometimes did (Issue #117).
    if ((await testServerMood()).fail)
      return { ok: false, error: "Couldn't count the categories." };
    return { categoryCounts: {}, sample: [] };
  }
  let counts = await supabase.rpc("import_category_counts", { target_import: importId });
  // A passing hiccup between the app and the database: try once more.
  if (counts.error)
    counts = await supabase.rpc("import_category_counts", { target_import: importId });
  if (counts.error) {
    console.error(`Import count check failed: ${counts.error.message}`);
    return { ok: false, error: "Couldn't count the categories." };
  }
  const imp = await supabase.from("imports").select("row_count").eq("id", importId).single();
  const total = imp.data?.row_count ?? 0;
  // 20 random row numbers; fetching only those keeps this quick for 9,000 rows.
  const wanted = new Set<number>();
  while (wanted.size < Math.min(20, total)) wanted.add(1 + Math.floor(Math.random() * total));
  const rows = await supabase
    .from("import_items")
    .select("row_number, raw_row, outcome, bookmarks(title, url, saved_at)")
    .eq("import_id", importId)
    .in("row_number", [...wanted])
    .order("row_number");
  if (rows.error) {
    console.error(`Import spot-check failed: ${rows.error.message}`);
    return { ok: false, error: "Couldn't load the spot-check." };
  }
  return {
    categoryCounts: Object.fromEntries(counts.data.map((c) => [c.path, c.bookmarks])),
    sample: rows.data.map((r) => {
      const raw = r.raw_row as unknown as RaindropRow;
      return {
        row: r.row_number,
        raw: { title: raw.title, url: raw.url, folder: raw.folder, created: raw.created },
        outcome: r.outcome ?? "",
        bookmark: r.bookmarks,
      };
    }),
  };
}

/** "Undo this import" (spec 8.0 rule 8, IMP-6). */
export async function undoImport(importId: string): Promise<{ ok: true } | Fail> {
  const supabase = await createSupabase();
  if (!supabase) return testMode() ? { ok: true } : notSetUp;
  const { error } = await supabase.rpc("undo_import", { target_import: importId });
  if (error?.code === "55000") return { ok: false, error: "Undo the newer import first." };
  if (error) return { ok: false, error: "Couldn't undo the import. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}
