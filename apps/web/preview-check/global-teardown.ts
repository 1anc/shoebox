import { switchOffJobClock } from "./global-setup";
import { onVercel } from "./test-user";

/**
 * The job clock check points staging's clock at the Vercel preview it checks.
 * Left like that, staging would keep waking that preview, which uses up
 * Vercel's free allowance and lets old code take staging's jobs.
 */
export default async function globalTeardown() {
  if (onVercel()) await switchOffJobClock();
}
