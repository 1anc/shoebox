import { NextResponse, type NextRequest } from "next/server";
import { testGuesses } from "@/app/library/test-library";
import { createSupabase } from "@/lib/supabase/server";

/**
 * The categories that fit a bookmark, best first (spec 2.1): worked out by the
 * database from its title, description, note, address and site, and what the
 * owner put where before. A plain request rather than a server action, because
 * Next.js sends those one at a time, so a guess would hold up the next save.
 * Runs as the signed-in person, so Row Level Security applies.
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabase();
  if (!supabase) {
    return process.env.SHOEBOX_TEST_LIBRARY === "1"
      ? answer(200, testGuesses[id] ?? ["bread"])
      : answer(503, null);
  }
  const { data, error } = await supabase.rpc("category_guesses", { bookmark: id });
  return error ? answer(502, null) : answer(200, data);
}

function answer(status: number, categories: string[] | null) {
  return NextResponse.json(
    { categories },
    { status, headers: { "Cache-Control": "private, no-store" } },
  );
}
