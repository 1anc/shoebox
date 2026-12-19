"use server";

import { revalidatePath } from "next/cache";
import { createSupabase } from "@/lib/supabase/server";

type Result = { ok: true } | { ok: false; error: string };

const TEST = () => process.env.SHOEBOX_TEST_LIBRARY === "1";

/**
 * Approves category suggestions (spec 4.4, CAT-2): each one adds the
 * bookmark to the category, creating a "+ new" category first. Runs as the owner,
 * so Row Level Security applies. Returns the ones that worked, for Undo.
 */
export async function approveSuggestions(ids: string[]): Promise<Result & { done?: string[] }> {
  const supabase = await createSupabase();
  if (!supabase) return TEST() ? { ok: true, done: ids } : notSetUp;
  const done: string[] = [];
  for (const id of ids) {
    const { error } = await supabase.rpc("approve_category_suggestion", { suggestion: id });
    if (!error) done.push(id);
    else console.error("Couldn't approve a suggestion", error.message);
  }
  revalidatePath("/", "layout");
  if (done.length < ids.length) {
    return {
      ok: false,
      done,
      error:
        done.length === 0
          ? "Couldn't approve that. Check your connection and try again."
          : `Approved ${done.length} of ${ids.length}. Try the rest again.`,
    };
  }
  return { ok: true, done };
}

/** Undo for Approve: takes the bookmarks back out, and the suggestions wait again. */
export async function undoApprovals(ids: string[]): Promise<Result> {
  const supabase = await createSupabase();
  if (!supabase) return TEST() ? { ok: true } : notSetUp;
  for (const id of ids) {
    const { error } = await supabase.rpc("undo_category_suggestion", { suggestion: id });
    if (error) return { ok: false, error: "Couldn't undo. Try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Skips suggestions. A skipped suggestion never comes back for that bookmark. */
export async function skipSuggestions(ids: string[], skip = true): Promise<Result> {
  const supabase = await createSupabase();
  if (!supabase) return TEST() ? { ok: true } : notSetUp;
  const { error } = await supabase
    .from("ai_suggestions")
    .update(
      skip
        ? { status: "rejected", decided_at: new Date().toISOString() }
        : { status: "pending", decided_at: null },
    )
    .in("id", ids)
    .eq("status", skip ? "pending" : "rejected");
  if (error) return { ok: false, error: "Couldn't skip that. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}

const notSetUp = { ok: false as const, error: "Review isn't set up on this copy of Shoebox yet." };
