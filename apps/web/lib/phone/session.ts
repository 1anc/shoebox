import { createClient } from "@supabase/supabase-js";
import { createAdmin } from "@/lib/jobs/admin";
import { supabaseConfig } from "@/lib/supabase/config";

/**
 * The Android app's sign-in (spec 10, decisions.md 2026-12-15). The owner is
 * signed in to Shoebox in Chrome on their phone and taps Connect. The server
 * makes a one-time sign-in token for their own email and the page hands it to
 * the app through a `shoebox://connect` link. The app swaps it here for its
 * own session (for saving in the background) and a second one-time token
 * that signs in its web view (the library). Each is a separate sign-in, so
 * refreshing one never signs the other out.
 */

/**
 * The app's address scheme, registered in its AndroidManifest.xml. Live
 * Shoebox opens the live app; previews open the test app ("Shoebox test"),
 * which can sit beside it on the phone.
 */
export function connectScheme(env: Record<string, string | undefined> = process.env): string {
  return env.VERCEL_ENV === "production" ? "shoebox" : "shoebox-test";
}

/** The link that opens the app with a one-time sign-in token. */
export function connectLink(site: string, tokenHash: string, scheme = connectScheme()): string {
  const params = new URLSearchParams({ token: tokenHash, site });
  return `${scheme}://connect?${params.toString()}`;
}

/** A one-time sign-in token for this person's own email. Used once, within the hour. */
export async function oneTimeToken(email: string): Promise<string | { error: string }> {
  const admin = createAdmin();
  if (!admin) return { error: "Connecting isn't set up on this copy of Shoebox yet." };
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  const tokenHash = link.data?.properties?.hashed_token;
  if (link.error || !tokenHash) return { error: "Couldn't connect. Try again." };
  return tokenHash;
}

export type PhoneSession = {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email: string;
  /** Signs in the app's web view, at /auth/confirm. */
  webTokenHash: string;
};

/** Swaps the token from the connect link for the app's own sign-ins. */
export async function phoneSession(tokenHash: string): Promise<PhoneSession | { error: string }> {
  const config = supabaseConfig();
  if (!config) return { error: "Connecting isn't set up on this copy of Shoebox yet." };
  const client = createClient(config.url, config.publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.verifyOtp({ type: "magiclink", token_hash: tokenHash });
  const email = data.user?.email;
  if (error || !data.session || !email) {
    return { error: "This connect link has expired or was used already. Tap Connect again." };
  }
  // Made only after the first token is used: a new token replaces an unused one.
  const webTokenHash = await oneTimeToken(email);
  if (typeof webTokenHash !== "string") return webTokenHash;
  const { access_token, refresh_token, expires_at } = data.session;
  return {
    accessToken: access_token,
    refreshToken: refresh_token,
    expiresAt: expires_at ?? 0,
    email,
    webTokenHash,
  };
}
