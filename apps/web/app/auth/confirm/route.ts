import { NextResponse, type NextRequest } from "next/server";
import { createSupabase } from "@/lib/supabase/server";

/**
 * Where the link in the sign-in email lands. Signs in, then opens the library.
 * Supabase's built-in email sends "code" (it only works in the browser that
 * asked for the link); our own email template, once it's back (Issue #63),
 * sends "token_hash", which works in any browser.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const supabase = await createSupabase();
  if (supabase && code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/", request.url));
  } else if (supabase && tokenHash) {
    const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL("/", request.url));
  }
  // An old or used link, or one opened in another browser: back to sign-in,
  // where a new link can be sent.
  return NextResponse.redirect(new URL("/sign-in", request.url));
}
