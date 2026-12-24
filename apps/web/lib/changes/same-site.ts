/**
 * Whether a request that changes something was sent by Shoebox's own pages.
 * The sign-in cookies alone aren't proof: another site could try to send
 * them along (the check Next.js makes for its server actions).
 */
export function fromThisSite(headers: Headers): boolean {
  const origin = headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  return new URL(origin).host === host;
}

/** Another site's form can send text but not JSON without the browser asking first. */
export const isJson = (headers: Headers) =>
  /^application\/json\b/i.test(headers.get("content-type") ?? "");
