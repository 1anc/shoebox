/** Where the live Shoebox web app is. Test builds point at a Vercel preview instead. */
export const LIVE_SITE = "https://bookmarking-app-one.vercel.app";

/** The Shoebox address this build of the app uses: SHOEBOX_SITE, or live. */
export function shoeboxSite(env: Record<string, string | undefined> = process.env): string {
  const site = env.SHOEBOX_SITE?.trim() || LIVE_SITE;
  const url = new URL(site);
  if (url.protocol !== "https:") throw new Error(`SHOEBOX_SITE must start with https:// (${site})`);
  return url.origin;
}
