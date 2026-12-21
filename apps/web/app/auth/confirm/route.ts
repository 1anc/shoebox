import { NextResponse, type NextRequest } from "next/server";
import { RETURN_COOKIE, returnPath } from "@/lib/return-to";
import { createSupabase } from "@/lib/supabase/server";

/**
 * Where the link in the sign-in email lands. Signs in, then opens the page
 * that was asked for before signing in, or the library (Issue #103).
 * Supabase's built-in email sends "code" (it only works in the browser that
 * asked for the link); our own email template, once it's back (Issue #63),
 * sends "token_hash", which works in any browser.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const supabase = await createSupabase();
  let signedIn = false;
  if (supabase && code) {
    signedIn = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (supabase && tokenHash) {
    signedIn = !(await supabase.auth.verifyOtp({ type: "email", token_hash: tokenHash })).error;
  }
  if (signedIn) {
    const back = returnPath(request.cookies.get(RETURN_COOKIE)?.value);
    const response = NextResponse.redirect(new URL(back, request.url));
    response.cookies.delete(RETURN_COOKIE);
    return response;
  }
  // An old or used link, or one opened in another browser: back to sign-in,
  // where a new link can be sent.
  return NextResponse.redirect(new URL("/sign-in", request.url));
}
