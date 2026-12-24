import { asOwner, type AdminClient } from "@shoebox/db/as-owner";
import type { Row } from "@shoebox/db";
import { fetchDetailsJob } from "@shoebox/core/enrich/fetch-details-job";
import { readPageJob } from "@shoebox/core/enrich/read-page-job";
import { importBatchJob } from "@shoebox/core/import/import-batch-job";
import { jobTypes, nextRetry, type JobType } from "@shoebox/core/jobs";
import type { AiSettings } from "@shoebox/core/ai";
import { dailyBudgetFrom, ownerBudget } from "@shoebox/core/ai/budget";
import { suggestCategoriesJob } from "@shoebox/core/organize/suggest-categories-job";
import { suggestTagsJob } from "@shoebox/core/organize/suggest-tags-job";
import { suggestIconJob, type IconJobPayload } from "@shoebox/core/organize/suggest-icon-job";
import { ICONS } from "@shoebox/ui/shoebox/icon-catalog";
import { createAdmin } from "./admin";
import { registerLiveWorker } from "./clock";
import { aiSettingsFor } from "./stand-in-ai";

type Job = Row<"jobs">;
type OwnerDb = ReturnType<typeof asOwner>;

/** What a job needs besides its owner's data. */
type JobContext = { ai: () => Promise<AiSettings | null> };

/** What each job type does. Its retry rules are in packages/core/src/jobs.ts. */
const handlers: Record<JobType, (db: OwnerDb, job: Job, ctx: JobContext) => Promise<void>> = {
  fetch_details: (db, job) => fetchDetailsJob(db, job.bookmark_id ?? ""),
  read_page: (db, job) => readPageJob(db, job.bookmark_id ?? ""),
  import_batch: (db, job) => importBatchJob(db, importIdOf(job)),
  suggest_categories: async (db, job, ctx) =>
    suggestCategoriesJob(db, job.bookmark_id ?? "", {
      settings: await ctx.ai(),
      budget: ownerBudget(db, dailyBudgetFrom()),
    }),
  suggest_icon: async (db, job, ctx) =>
    suggestIconJob(db, job.payload as IconJobPayload, {
      settings: await ctx.ai(),
      budget: ownerBudget(db, dailyBudgetFrom()),
      icons: ICON_CHOICES,
    }),
  suggest_tags: async (db, job, ctx) =>
    suggestTagsJob(db, job.bookmark_id ?? "", {
      settings: await ctx.ai(),
      budget: ownerBudget(db, dailyBudgetFrom()),
    }),
};

function importIdOf(job: Job): string {
  const payload = job.payload as { import_id?: unknown } | null;
  return typeof payload?.import_id === "string" ? payload.import_id : "";
}

/** The icons AI may suggest: exactly the ones the icon picker offers (spec 4.2). */
const ICON_CHOICES = ICONS.map((i) => ({ name: i.name, words: i.words }));

/** Jobs claimed per round, and the time left for starting another round. */
const BATCH = 5;
const BUDGET_MS = 45_000;

/**
 * The minute worker (architecture pattern 1): claims due jobs, runs them,
 * and stops well before the Vercel function's time limit. Returns how many
 * jobs it ran.
 */
export async function runDueJobs(
  admin: AdminClient | null = createAdmin(),
  options: { first?: string } = {},
): Promise<number> {
  if (!admin) return 0;
  await registerLiveWorker(admin);
  const started = Date.now();
  let ran = 0;
  // A save runs its own bookmark's jobs first: its details, then the AI
  // suggestions those queue, so they reach the open save sheet in seconds
  // even when older jobs are waiting (spec 2.1, 4.4).
  if (options.first) {
    while (Date.now() - started < BUDGET_MS) {
      const { data: jobs, error } = await admin.rpc("claim_bookmark_jobs", {
        p_bookmark_id: options.first,
        max_jobs: BATCH,
      });
      // Never stop the usual run over this, for example while the new
      // function isn't in the database yet.
      if (error) {
        console.error(`Couldn't claim the save's jobs: ${error.message}`);
        break;
      }
      if (!jobs.length) break;
      await Promise.all(jobs.map((job) => runOne(admin, job)));
      ran += jobs.length;
    }
  }
  while (Date.now() - started < BUDGET_MS) {
    const { data: jobs, error } = await admin.rpc("claim_jobs", { max_jobs: BATCH });
    if (error) throw new Error(`Couldn't claim jobs: ${error.message}`);
    if (!jobs.length) break;
    await Promise.all(jobs.map((job) => runOne(admin, job)));
    ran += jobs.length;
  }
  return ran;
}

/** How long a job of a type this version doesn't know waits before it is offered again. */
const UNKNOWN_TYPE_WAIT_MS = 10 * 60_000;

async function runOne(admin: AdminClient, job: Job): Promise<void> {
  const db = asOwner(admin, job.owner_id);
  if (!Object.hasOwn(handlers, job.type)) {
    // Previews share one staging database, so an older preview can claim a
    // job type that a newer branch added. Hand it back untouched, without
    // using up a try, for a worker that knows it.
    await db
      .update("jobs", {
        status: "queued",
        attempts: Math.max(0, job.attempts - 1),
        run_after: new Date(Date.now() + UNKNOWN_TYPE_WAIT_MS).toISOString(),
        last_error: `This version of the worker doesn't know the job type ${job.type}`,
      })
      .eq("id", job.id);
    console.warn(`Job ${job.type} ${job.id} handed back: unknown type`);
    return;
  }
  try {
    await handlers[job.type](db, job, { ai: () => aiSettingsFor(admin, job.owner_id) });
    await db.update("jobs", { status: "done", last_error: null }).eq("id", job.id);
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 500);
    const retryAt = nextRetry(job.type, job.attempts, new Date());
    await db
      .update("jobs", {
        status: retryAt ? "queued" : "failed",
        run_after: retryAt?.toISOString(),
        last_error: message,
      })
      .eq("id", job.id);
    const needsDetailsAfter = jobTypes[job.type].needsDetailsAfter;
    if (job.bookmark_id && needsDetailsAfter && job.attempts >= needsDetailsAfter) {
      // Never undoes details another path filled meanwhile (Issue #142).
      await db
        .update("bookmarks", { processing_state: "needs_details" })
        .eq("id", job.bookmark_id)
        .neq("processing_state", "done");
    }
    // Logs keep links and error messages, never note text (architecture pattern 12).
    console.error(`Job ${job.type} ${job.id} failed (try ${job.attempts}): ${message}`);
  }
}
