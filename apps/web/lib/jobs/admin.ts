import { createClient } from "@supabase/supabase-js";
import type { AdminClient } from "@shoebox/db/as-owner";
import { supabaseConfig } from "../supabase/config";

/**
 * The admin client for background workers. It skips Row Level Security, so
 * it is only ever handed to the job queue and to asOwner (architecture
 * pattern 10). Null when the copy has no secret key.
 */
export function createAdmin(): AdminClient | null {
  const config = supabaseConfig();
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!config || !secretKey) return null;
  return createClient(config.url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
