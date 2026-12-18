/**
 * The server's link fetcher (architecture pattern 11). It refuses private
 * and local network addresses, also after each redirect, and stops after
 * about 20 seconds or 10 MB. For details it reads only the start of the page.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const TIMEOUT_MS = 20_000;
const MAX_BYTES = 10 * 1024 * 1024;
/** Details sit in the <head>; reading further only wastes time. */
const ENOUGH_FOR_DETAILS = 512 * 1024;
const MAX_REDIRECTS = 5;
const USER_AGENT = "Mozilla/5.0 (compatible; Shoebox/1.0; personal bookmark details)";

export type FetchedPage = { finalUrl: string; status: number; contentType: string; html: string };

/** True for addresses that point into a private or local network. */
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a = 0, b = 0] = ip.split(".").map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      a >= 224
    );
  }
  const v6 = ip.toLowerCase();
  if (v6.startsWith("::ffff:")) return isPrivateAddress(v6.slice(7));
  return (
    v6 === "::" ||
    v6 === "::1" ||
    v6.startsWith("fc") ||
    v6.startsWith("fd") ||
    v6.startsWith("fe8") ||
    v6.startsWith("fe9") ||
    v6.startsWith("fea") ||
    v6.startsWith("feb")
  );
}

async function assertPublic(url: URL): Promise<void> {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Not a web link");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (!addresses.length || addresses.some(isPrivateAddress)) {
    throw new Error("Refused: the link points into a private network");
  }
}

/**
 * Fetches a page. By default only the start is read (enough for details);
 * `whole` reads the whole page, up to 10 MB, for Reader text.
 */
export async function fetchPage(link: string, { whole = false } = {}): Promise<FetchedPage> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(link);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublic(url);
    const response = await fetch(url, {
      redirect: "manual",
      signal,
      headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,*/*;q=0.8" },
    });
    const location = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && location) {
      await response.body?.cancel();
      url = new URL(location, url);
      continue;
    }
    const contentType = response.headers.get("content-type") ?? "";
    // HTML for pages, JSON for oEmbed answers (YouTube, Vimeo); other files aren't read.
    const readable = contentType.includes("html") || contentType.includes("json");
    const html = readable ? await readText(response, whole) : "";
    if (!readable) await response.body?.cancel();
    return { finalUrl: url.toString(), status: response.status, contentType, html };
  }
  throw new Error("Too many redirects");
}

async function readText(response: Response, whole: boolean): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  while (bytes < (whole ? MAX_BYTES : ENOUGH_FOR_DETAILS)) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    text += decoder.decode(value, { stream: true });
    if (!whole && /<\/head>/i.test(text)) break;
  }
  await reader.cancel();
  return text;
}
