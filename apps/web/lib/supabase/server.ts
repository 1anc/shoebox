import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@shoebox/db";
import { supabaseConfig } from "./config";

/**
 * A Supabase client that acts as the signed-in person, for server
 * components, server actions and route handlers. Row Level Security limits
 * it to that person's own rows. Returns null when Supabase isn't set up yet.
 */
export async function createSupabase() {
  const config = supabaseConfig();
  if (!config) return null;
  const cookieStore = await cookies();
  return createServerClient<Database>(config.url, config.publishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        // Server components can't set cookies; the proxy refreshes them instead.
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {}
      },
    },
  });
}

/** The signed-in person's id, or "" when nobody is. */
export async function signedInAs(): Promise<string> {
  const supabase = await createSupabase();
  const claims = await supabase?.auth.getClaims();
  return claims?.data?.claims.sub ?? "";
}
