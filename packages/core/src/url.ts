/**
 * The one URL module (architecture pattern 5): link cleaning, the duplicate
 * key and finding links in shared text. Imports, "links mentioned" and the
 * extension use it too, so its rules live only here.
 */

/**
 * Known tracking codes (spec 2.3b). Only these are removed; unknown
 * parameters are always kept, so links that need them still work.
 */
const TRACKING_PARAMS = new Set([
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "igshid",
  "igsh",
  "mc_cid",
  "mc_eid",
  "yclid",
  "_hsenc",
  "_hsmi",
  "mkt_tok",
  "ref_src",
  "ref_url",
]);
/** Parameters removed only on these sites, where they are share codes. */
const SITE_TRACKING: Record<string, string[]> = {
  "youtube.com": ["si", "feature", "pp"],
  "youtu.be": ["si", "feature"],
  "open.spotify.com": ["si"],
  "x.com": ["s", "t"],
  "twitter.com": ["s", "t"],
  "reddit.com": ["share_id", "rdt"],
};

const bareHost = (host: string) => host.toLowerCase().replace(/^(www\.|m\.|old\.|new\.)/, "");

/** Parses a link, adding https:// when it was typed without one. Null if it isn't a web link. */
export function parseLink(input: string): URL | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url;
  } catch {
    return null;
  }
}

/** The link without known tracking codes (spec 2.3b, LINK-1). */
export function cleanLink(input: string): string {
  const url = parseLink(input);
  if (!url) return input.trim();
  const siteParams = SITE_TRACKING[bareHost(url.hostname)] ?? [];
  for (const key of [...url.searchParams.keys()]) {
    const k = key.toLowerCase();
    if (k.startsWith("utm_") || TRACKING_PARAMS.has(k) || siteParams.includes(k)) {
      url.searchParams.delete(key);
    }
  }
  return url.toString();
}

/**
 * The key used to spot a link that is already saved: the cleaned link
 * without http(s), "www.", the #part or a trailing slash, with the host in
 * lower case and the parameters sorted.
 */
export function normalizeLink(input: string): string {
  const url = parseLink(cleanLink(input));
  if (!url) return input.trim().toLowerCase();
  url.searchParams.sort();
  const path = url.pathname.replace(/\/+$/, "");
  const query = url.searchParams.toString();
  return `${bareHost(url.hostname)}${path}${query ? `?${query}` : ""}`;
}

/** The site's name as shown in the list until details arrive, e.g. "nature.com". */
export function siteName(input: string): string {
  const url = parseLink(input);
  return url ? url.hostname.toLowerCase().replace(/^www\./, "") : "";
}

/** The first web link in a piece of text, with where it starts and ends. */
export function findFirstLink(text: string): { link: string; start: number; end: number } | null {
  const match =
    /\bhttps?:\/\/[^\s<>"]+|\b(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/[^\s<>"]*/i.exec(
      text,
    );
  if (!match) return null;
  // Closing punctuation after a link usually belongs to the sentence.
  const link = match[0].replace(/[.,;:!?)\]]+$/, "");
  if (!parseLink(link)) return null;
  return { link, start: match.index, end: match.index + link.length };
}
