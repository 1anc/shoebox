import { NextResponse, type NextRequest } from "next/server";
import { savedCopy } from "@shoebox/core/archive";
import { storageFromEnv } from "@shoebox/core/storage";
import { createSupabase } from "@/lib/supabase/server";

/** How long a link to a saved copy works. Long enough to load it, no longer. */
const LINK_SECONDS = 300;

/**
 * Opens a bookmark's saved copy (spec 6.1, 8.3): checks it is the signed-in
 * person's, then sends the browser to a short-lived link to the file in R2.
 * The copy is served from R2's own address, never from Shoebox's, and carries
 * a no-scripts policy (architecture pattern 11).
 */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createSupabase();
  const store = storageFromEnv(process.env);
  if (!supabase || !store)
    return plain(503, "Saved copies aren't set up on this copy of Shoebox yet.");
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return plain(401, "Sign in to see this saved copy.");
  const copy = await savedCopy(supabase, id);
  if (copy.state !== "ready") return plain(404, "There is no saved copy of this page yet.");
  const response = NextResponse.redirect(await store.signedUrl(copy.storageKey, LINK_SECONDS), 302);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

function plain(status: number, text: string) {
  return new NextResponse(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
