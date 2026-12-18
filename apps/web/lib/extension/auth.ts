import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@shoebox/db";
import { supabaseConfig } from "../supabase/config";

/**
 * The Vivaldi extension's own sign-in (spec 10): it sends its access token
 * with each call, and this turns it into a Supabase client that acts as that
 * person, so Row Level Security limits it to their own rows.
 */
export type ExtensionAuth =
  | { ok: true; supabase: SupabaseClient<Database>; userId: string }
  | { ok: false; response: Response };

export const json = (body: unknown, status = 200) => Response.json(body, { status });

export async function extensionAuth(request: Request): Promise<ExtensionAuth> {
  const config = supabaseConfig();
  if (!config) {
    return {
      ok: false,
      response: json({ error: "Saving isn't set up on this copy of Shoebox yet." }, 503),
    };
  }
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  const signedOut = {
    ok: false as const,
    response: json({ error: "signed-out" }, 401),
  };
  if (!token) return signedOut;
  const supabase = createClient<Database>(config.url, config.publishableKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data } = await supabase.auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (!userId) return signedOut;
  return { ok: true, supabase, userId };
}

/** Reads a JSON body; null when it isn't an object. */
export async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export const text = (value: unknown, max = 4000) =>
  typeof value === "string" ? value.slice(0, max) : "";
