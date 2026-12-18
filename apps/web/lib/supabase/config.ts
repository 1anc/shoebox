/**
 * Where the app finds its Supabase project. Previews and a developer's
 * computer point at staging, the live site at live (docs/decisions.md).
 * Both values are public: they are meant to be inside the app.
 */
export type SupabaseConfig = { url: string; publishableKey: string };

export function supabaseConfig(
  env: Record<string, string | undefined> = process.env,
): SupabaseConfig | null {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && publishableKey ? { url, publishableKey } : null;
}
