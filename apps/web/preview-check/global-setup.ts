import { admin, onVercel, TEST_EMAIL, testUserId } from "./test-user";

/** Points the job clock at an address that leads nowhere, so it wakes no app. */
export async function switchOffJobClock() {
  const { error } = await admin().rpc("set_job_worker", {
    url: "https://no-worker.shoebox.invalid/api/jobs/run",
  });
  if (error) throw new Error(`Couldn't switch off the job clock: ${error.message}`);
}

/**
 * The test account has to exist before quick sign-in is tried, and a temporary
 * database starts without it.
 *
 * A run on GitHub's machine has no public address, so staging's job clock
 * can't call it, and must not wake some older preview for this run's jobs.
 */
export default async function globalSetup() {
  await testUserId(TEST_EMAIL);
  if (!onVercel()) await switchOffJobClock();
}
