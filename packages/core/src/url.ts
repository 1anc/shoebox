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
 * A Reddit post's ID, read from any of the links apps share for it:
 * /r/sub/comments/ID/title, /comments/ID, /user/name/comments/ID, /gallery/ID,
 * redd.it/ID, share.redd.it/preview/post/ID, or a single comment's link (which saves the whole post, spec 3).
 * The same post comes from different apps with different links (Issue #61),
 * so its ID is what makes it the same bookmark. Null for anything else,
 * including the Reddit app's /s/ share links, whose post is only known once
 * the server follows them.
 */
function redditPostId(url: URL): string | null {
  const host = bareHost(url.hostname);
  const parts = url.pathname.split("/").filter(Boolean);
  const id = (p: string | undefined) => (p && /^[a-z0-9]{3,12}$/i.test(p) ? p.toLowerCase() : null);
  if (host === "redd.it") return parts.length === 1 ? id(parts[0]) : null;
  if (host === "share.redd.it") {
    // share.redd.it/preview/post/ID
    return parts[0] === "preview" && parts[1] === "post" ? id(parts[2]) : null;
  }
  if (host !== "reddit.com" && !host.endsWith(".reddit.com")) return null;
  const [first, second, third, fourth] = parts.map((p) => p.toLowerCase());
  if (first === "comments" || first === "gallery") return id(second);
  if ((first === "r" || first === "u" || first === "user") && third === "comments")
    return id(fourth);
  return null;
}

/**
 * The key used to spot a link that is already saved: the cleaned link
 * without http(s), "www.", the #part or a trailing slash, with the host in
 * lower case and the parameters sorted. A Reddit post's key is its post ID.
 */
export function normalizeLink(input: string): string {
  const url = parseLink(cleanLink(input));
  if (!url) return input.trim().toLowerCase();
  const post = redditPostId(url);
  if (post) return `reddit.com/comments/${post}`;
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

/**
 * The place a link is from, for guessing its categories (spec 2.1): the
 * subreddit for Reddit ("r/homelab"), otherwise the site without "www." and
 * the like. The database's link_place() follows the same rules (checked in
 * supabase/tests/category-habits.sql against the same examples).
 */
export function linkPlace(input: string): string {
  const url = parseLink(input);
  if (!url) return "";
  const host = bareHost(url.hostname);
  const subreddit = /^\/r\/([a-z0-9_]+)/i.exec(url.pathname)?.[1];
  if (subreddit && (host === "reddit.com" || host.endsWith(".reddit.com"))) {
    return `r/${subreddit.toLowerCase()}`;
  }
  return host;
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
