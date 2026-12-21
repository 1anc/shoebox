/**
 * Every background job type, with the runner it uses and how it retries
 * (architecture pattern 1). Add a new job type here and nowhere else.
 */
import type { Enum } from "@shoebox/db";

export type JobType = Enum<"job_type">;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

type JobSpec = {
  /** "minute": short jobs run by the Vercel worker. "batch": GitHub Actions (headless browser). */
  runner: "minute" | "batch";
  /** Waits before each retry. After the last one the job is marked failed. */
  retryDelays: number[];
  /** After this many failed tries the bookmark shows "needs details" (spec 2.3). */
  needsDetailsAfter?: number;
};

export const jobTypes: Record<JobType, JobSpec> = {
  // Spec 2.3: quick retries after about 1 minute, 10 minutes and 1 hour,
  // then once a day for 7 more days.
  fetch_details: {
    runner: "minute",
    retryDelays: [MINUTE, 10 * MINUTE, HOUR, ...Array<number>(7).fill(DAY)],
    needsDetailsAfter: 4,
  },
  // Spec 6.1: Reader text. A few quick retries; a page that still fails
  // keeps its Page tab, and Reader says there's no text.
  read_page: {
    runner: "minute",
    retryDelays: [MINUTE, 10 * MINUTE, HOUR],
  },
  // Spec 8.0 rule 9: an import that stops carries on where it stopped.
  import_batch: {
    runner: "minute",
    retryDelays: [MINUTE, 10 * MINUTE, HOUR, DAY],
  },
  // Spec 4.4: AI category suggestions after the details arrive. Rate limits
  // and the daily budget don't count as failures: the job queues itself
  // again for later. These retries are for real errors, such as a bad answer.
  suggest_categories: {
    runner: "minute",
    retryDelays: [10 * MINUTE, HOUR, DAY],
  },
  // Spec 4.2: an AI icon suggestion when a category is created or renamed,
  // queued by the database. Same rules as suggest_categories.
  suggest_icon: {
    runner: "minute",
    retryDelays: [10 * MINUTE, HOUR, DAY],
  },
  // Spec 4.3: AI tags after the details arrive, added without asking.
  // Same rules as suggest_categories.
  suggest_tags: {
    runner: "minute",
    retryDelays: [10 * MINUTE, HOUR, DAY],
  },
};

/**
 * When a failed job should run again, or null when it has used all its
 * retries. `attempts` counts tries so far, including the one that failed.
 */
export function nextRetry(type: JobType, attempts: number, now: Date): Date | null {
  const delay = jobTypes[type].retryDelays[attempts - 1];
  return delay === undefined ? null : new Date(now.getTime() + delay);
}
