import { createClient } from "@supabase/supabase-js";
import { json, readBody, text } from "@/lib/extension/auth";
import { supabaseConfig } from "@/lib/supabase/config";

/**
 * Keeps the extension signed in: swaps its refresh token for a fresh
 * session, so it only ever needs to know Shoebox's address.
 */
export async function POST(request: Request) {
  const config = supabaseConfig();
  if (!config) return json({ error: "Saving isn't set up on this copy of Shoebox yet." }, 503);
  const refreshToken = text((await readBody(request))?.refreshToken, 500);
  if (!refreshToken) return json({ error: "signed-out" }, 401);
  const supabase = createClient(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.refreshSession({ refresh_token: refreshToken });
  // An old or revoked token means signing in again; anything else is worth retrying.
  if (error && error.status !== undefined && error.status < 500) {
    return json({ error: "signed-out" }, 401);
  }
  if (error || !data.session) return json({ error: "Couldn't reach the sign-in service." }, 502);
  const { access_token, refresh_token, expires_at } = data.session;
  return json({ accessToken: access_token, refreshToken: refresh_token, expiresAt: expires_at });
}
