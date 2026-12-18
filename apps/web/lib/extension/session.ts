import { createClient } from "@supabase/supabase-js";
import { createAdmin } from "@/lib/jobs/admin";
import { supabaseConfig } from "@/lib/supabase/config";

export type ExtensionSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email: string;
};

/**
 * A new sign-in for the extension, for the person already signed in on the
 * web app (spec 10). It is a separate session, not a copy of the web app's:
 * Supabase allows each refresh token to be used once, so sharing one would
 * sign both out. The admin key makes a one-time sign-in token for this
 * person's own email, which is used at once and never sent anywhere.
 */
export async function newExtensionSession(
  email: string,
): Promise<ExtensionSession | { error: string }> {
  const config = supabaseConfig();
  const admin = createAdmin();
  if (!config || !admin) return { error: "Connecting isn't set up on this copy of Shoebox yet." };
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) return { error: "Couldn't connect. Try again." };
  const client = createClient(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  if (error || !data.session) return { error: "Couldn't connect. Try again." };
  const { access_token, refresh_token, expires_at } = data.session;
  return {
    accessToken: access_token,
    refreshToken: refresh_token,
    expiresAt: expires_at ?? 0,
    email,
  };
}
