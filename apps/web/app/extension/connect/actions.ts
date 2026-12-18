"use server";

import { newExtensionSession, type ExtensionSession } from "@/lib/extension/session";
import { createSupabase } from "@/lib/supabase/server";

/** Signs the Vivaldi extension in as the person signed in here (spec 10). */
export async function connectExtension(): Promise<ExtensionSession | { error: string }> {
  const supabase = await createSupabase();
  if (!supabase) return { error: "Connecting isn't set up on this copy of Shoebox yet." };
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email) return { error: "Sign in to Shoebox first, then try again." };
  return newExtensionSession(data.user.email);
}
