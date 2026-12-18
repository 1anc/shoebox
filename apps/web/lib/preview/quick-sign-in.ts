/**
 * Quick sign-in on previews (spec 10, Issue #119). Each Vercel preview has its
 * own address, so a sign-in can't carry over between previews, and Supabase's
 * built-in sender allows only 2 sign-in emails an hour. So previews offer a
 * button that signs in as one set email in the staging database, with no email.
 *
 * It is allowed only on a Vercel preview, and only when PREVIEW_SIGN_IN_EMAIL
 * is set, which is set in Vercel's Preview environment only. Live and a
 * developer's computer never get it. Previews stay behind Vercel's own sign-in
 * wall (Deployment Protection), which is what keeps this button private.
 */
export function quickSignInEmail(
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (env.VERCEL_ENV !== "preview") return null;
  const email = env.PREVIEW_SIGN_IN_EMAIL?.trim().toLowerCase();
  return email && email.includes("@") ? email : null;
}
