import type { AdminClient } from "@shoebox/db/as-owner";
import { aiSettings, STAND_IN_AI, type AiSettings } from "@shoebox/core/ai";

/**
 * Which AI answers an owner's jobs. The preview check's test account is marked
 * `app_metadata.ai = "stand-in"` (only the admin key can set that), and on
 * previews it gets the stand-in AI, so test runs don't use up the real AI's
 * daily allowance. Live never uses the stand-in, whatever the mark says.
 */
export async function aiSettingsFor(
  admin: AdminClient,
  ownerId: string,
  env: Record<string, string | undefined> = process.env,
): Promise<AiSettings | null> {
  if (env.VERCEL_ENV !== "production" && (await markedStandIn(admin, ownerId))) {
    return STAND_IN_AI;
  }
  return aiSettings(env);
}

async function markedStandIn(admin: AdminClient, ownerId: string): Promise<boolean> {
  // Read fresh every time: the preview check switches the mark off for its one
  // real-AI step, and AI jobs are few enough that this costs nothing noticeable.
  const { data, error } = await admin.auth.admin.getUserById(ownerId);
  if (error) return false;
  return data.user?.app_metadata?.ai === "stand-in";
}
