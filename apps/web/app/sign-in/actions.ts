"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  cleanEmail,
  signInMessages,
  signInProblem,
  type SignInProblem,
} from "@shoebox/core/accounts";
import { oneTimeToken } from "@/lib/phone/session";
import { quickSignInEmail } from "@/lib/preview/quick-sign-in";
import { RETURN_COOKIE, returnPath } from "@/lib/return-to";
import { createSupabase } from "@/lib/supabase/server";

export type SignInState = {
  /** The email the link was sent to; set once the email is on its way. */
  sentTo?: string;
  /** What was typed, so a problem doesn't wipe the field. */
  typed?: string;
  error?: string;
};

const fail = (problem: SignInProblem, typed: string): SignInState => ({
  typed,
  error: signInMessages[problem],
});

/** Emails a sign-in link to an existing account. */
export async function sendLink(_prev: SignInState, form: FormData): Promise<SignInState> {
  const typed = String(form.get("email") ?? "");
  const email = cleanEmail(typed);
  if (!email) return fail("bad-email", typed);
  const supabase = await createSupabase();
  if (!supabase) return fail("not-set-up", typed);

  // The link in the email comes back to whichever copy sent it (live or a preview).
  const origin = (await headers()).get("origin") ?? "";
  const { error } = await supabase.auth.signInWithOtp({
    email,
    // Nobody can create an account by signing in (spec 10: invite-only).
    options: { shouldCreateUser: false, emailRedirectTo: `${origin}/auth/confirm` },
  });
  if (error) return fail(signInProblem(error.code), typed);
  return { sentTo: email };
}

/**
 * Quick sign-in, on previews only (spec 10, Issue #119): signs in as the set
 * preview email in the staging database, with no email. A one-time sign-in
 * token is made with the secret key and used at once, here on the server.
 * Then it opens the page that was asked for before signing in.
 */
export async function quickSignIn(): Promise<SignInState> {
  const email = quickSignInEmail();
  if (!email) return { error: "Quick sign-in only works on previews." };
  const token = await oneTimeToken(email);
  const supabase = await createSupabase();
  if (typeof token !== "string" || !supabase) {
    return { error: "Quick sign-in didn't work. Use the email link instead." };
  }
  const { error } = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: token });
  if (error) return { error: "Quick sign-in didn't work. Use the email link instead." };
  // Back to the page that was asked for before signing in (Issue #103).
  const jar = await cookies();
  const back = returnPath(jar.get(RETURN_COOKIE)?.value);
  jar.delete(RETURN_COOKIE);
  redirect(back);
}
