import { NextResponse, type NextRequest } from "next/server";
import { testIdeas } from "@/app/library/test-library";
import { createSupabase } from "@/lib/supabase/server";

/**
 * The new categories the AI suggested for a bookmark and the owner hasn't
 * decided on yet (spec 4.4), for the picker on the Details tab. A plain
 * request for the same reason as the guesses (../category-guesses): it must
 * never hold up a save. Runs as the signed-in person, so Row Level Security
 * applies.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabase();
  if (!supabase) {
    return process.env.SHOEBOX_TEST_LIBRARY === "1"
      ? answer(200, testIdeas[id] ?? [])
      : answer(503, null);
  }
  const { data, error } = await supabase
    .from("ai_suggestions")
    .select("id, proposed_name, proposed_parent_id, target:target_category_id (deleted_at)")
    .eq("bookmark_id", id)
    .eq("kind", "category")
    .eq("status", "pending")
    .not("proposed_name", "is", null)
    .order("confidence", { ascending: false });
  if (error) return answer(502, null);
  return answer(
    200,
    // One whose category was made by now is an existing category, not a new
    // one, unless that category went to Trash (Undo in Review does that).
    data
      .filter((s) => !s.target || s.target.deleted_at)
      .map((s) => ({ id: s.id, name: s.proposed_name ?? "", parentId: s.proposed_parent_id })),
  );
}

type Idea = { id: string; name: string; parentId: string | null };

function answer(status: number, ideas: Idea[] | null) {
  return NextResponse.json(
    { ideas },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}
