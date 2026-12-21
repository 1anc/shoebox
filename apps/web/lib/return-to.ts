/**
 * Where to go after signing in (Issue #103). A signed-out visitor is sent to
 * the sign-in screen; the page they asked for, with its address (filters, an
 * open bookmark), waits in this cookie until the sign-in is done. The email
 * link has to be opened in the same browser anyway (spec 10), so a cookie is
 * enough, and nothing needs adding to Supabase's list of allowed links.
 */
export const RETURN_COOKIE = "shoebox-return";

/** How long the page waits: long enough to fetch a sign-in email. */
export const RETURN_MAX_AGE = 60 * 30;

/**
 * The page to open after signing in: a path inside Shoebox, or the Library
 * for anything else (another site, the sign-in pages, nonsense).
 */
export function returnPath(raw: string | undefined): string {
  if (!raw || raw.length > 2000) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  if (/^\/(sign-in|auth)(\/|\?|$)/.test(raw)) return "/";
  return raw;
}
