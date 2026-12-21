import { admin, onVercel } from "./test-user";

/**
 * A run on GitHub's machine has no public address, so staging's job clock
 * can't call it. Left alone, the clock would keep calling the last Vercel
 * preview that was checked: that preview would take this run's jobs, and use
 * up Vercel's free allowance. An address that leads nowhere stops both.
 */
export default async function globalSetup() {
  if (onVercel()) return;
  const { error } = await admin().rpc("set_job_worker", {
    url: "https://no-worker.shoebox.invalid/api/jobs/run",
  });
  if (error) throw new Error(`Couldn't switch off staging's job clock: ${error.message}`);
}
