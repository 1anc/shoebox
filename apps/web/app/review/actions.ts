"use server";

import { revalidatePath } from "next/cache";
import { createSupabase } from "@/lib/supabase/server";
import { setCategoryIcon } from "../library/category-actions";
import { testServerMood } from "../library/test-library";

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

/**
 * Marks "+ new" suggestions as approved once the category picker has made the
 * category and put the bookmark in it (spec 2.1). Only the suggestion
 * changes: the bookmark's categories stay as the owner last left them.
 */
export async function markApproved(
  made: { suggestionId: string; categoryId: string }[],
): Promise<Result> {
  const supabase = await createSupabase();
  if (!supabase) return TEST() ? { ok: true } : notSetUp;
  let ok = true;
  for (const { suggestionId, categoryId } of made) {
    const { error } = await supabase
      .from("ai_suggestions")
      .update({
        status: "approved",
        decided_at: new Date().toISOString(),
        target_category_id: categoryId,
      })
      .eq("id", suggestionId)
      .eq("kind", "category")
      .eq("status", "pending");
    if (error) {
      ok = false;
      console.error("Couldn't mark a suggestion as approved", error.message);
    }
  }
  revalidatePath("/", "layout");
  return ok ? { ok } : { ok, error: "Couldn't update Review. Try again there." };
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
  if (!supabase) {
    if (!TEST()) return notSetUp;
    const { fail } = await testServerMood();
    return fail ? { ok: false, error: "Couldn't skip that. Try again." } : { ok: true };
  }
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

/**
 * Decides an icon suggestion (spec 4.2): sets the category's icon to the AI's
 * pick (approved) or to the one the owner chose instead (the AI's is then skipped).
 * With `undo`, puts the old icon back and the suggestion waits again.
 */
export async function decideIcon(
  suggestionId: string,
  categoryId: string,
  icon: string,
  outcome: "approved" | "rejected" | "undo",
): Promise<Result> {
  const supabase = await createSupabase();
  if (!supabase) return TEST() ? { ok: true } : notSetUp;
  const set = await setCategoryIcon(categoryId, icon);
  if (!set.ok) return set;
  const { error } = await supabase
    .from("ai_suggestions")
    .update(
      outcome === "undo"
        ? { status: "pending", decided_at: null }
        : { status: outcome, decided_at: new Date().toISOString() },
    )
    .eq("id", suggestionId);
  if (error) return { ok: false, error: "Couldn't save that. Try again." };
  revalidatePath("/", "layout");
  return { ok: true };
}
