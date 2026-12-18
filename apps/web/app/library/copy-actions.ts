"use server";

import { savedCopy, type SavedCopy } from "@shoebox/core/archive";
import { createSupabase } from "@/lib/supabase/server";

/** Whether a bookmark has a saved copy yet, for the Saved copy tab (spec 6.1). */
export async function loadSavedCopy(bookmarkId: string): Promise<SavedCopy> {
  // The browser tests' made-up library has no database: every copy is still coming.
  if (process.env.SHOEBOX_TEST_LIBRARY === "1") return { state: "coming" };
  const supabase = await createSupabase();
  if (!supabase) return { state: "none" };
  return savedCopy(supabase, bookmarkId);
}
