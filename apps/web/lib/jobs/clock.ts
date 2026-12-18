import type { AdminClient } from "@shoebox/db/as-owner";

/**
 * The job clock (Issue #61, architecture pattern 1): Supabase Cron checks the
 * jobs table every minute and calls /api/jobs/run when a job is due. It needs
 * to know the live app's address, so the live app writes it into the
 * database the first time its worker runs on each server. Previews leave it
 * alone: staging is pointed at a preview only by the preview check.
 */
let registered = false;

export function liveWorkerAddress(
  env: Record<string, string | undefined> = process.env,
): string | null {
  const host = env.VERCEL_PROJECT_PRODUCTION_URL;
  if (env.VERCEL_ENV !== "production" || !host) return null;
  return `https://${host}/api/jobs/run`;
}

export async function registerLiveWorker(admin: AdminClient): Promise<void> {
  const url = liveWorkerAddress();
  if (registered || !url) return;
  const { error } = await admin.rpc("set_job_worker", { url });
  if (error) {
    console.error(`Couldn't tell the job clock the worker's address: ${error.message}`);
    return;
  }
  registered = true;
}

/** Whether a call to the worker carries the job clock's secret ("Bearer <secret>"). */
export async function isJobClockCall(admin: AdminClient, authorization: string | null) {
  const token = /^Bearer (\S+)$/.exec(authorization ?? "")?.[1];
  if (!token) return false;
  const { data, error } = await admin.rpc("job_worker_secret_matches", { token });
  if (error) {
    console.error(`Couldn't check the job clock's secret: ${error.message}`);
    return false;
  }
  return data === true;
}
