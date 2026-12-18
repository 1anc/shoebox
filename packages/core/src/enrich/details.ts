/**
 * Reads a page's details from its HTML (spec 2.3): OpenGraph and standard
 * meta tags first, then the <title>. Only the <head> is needed.
 */
import type { Enum } from "@shoebox/db";

export type PageDetails = {
  title: string;
  description: string;
  siteName: string;
  type: Enum<"bookmark_type">;
};

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

/** Turns &amp;, &#39; and &#x27; back into characters, and tidies spaces. */
export function decodeText(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
      if (code[0] === "#") {
        const n =
          code[1]?.toLowerCase() === "x" ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** All <meta> tags as name/property → content, first one wins. */
function metaTags(html: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const attrs = new Map<string, string>();
    for (const m of tag.matchAll(/([a-z:-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi)) {
      attrs.set(m[1]!.toLowerCase(), m[3] ?? m[4] ?? m[5] ?? "");
    }
    const key = (attrs.get("property") ?? attrs.get("name") ?? "").toLowerCase();
    const content = attrs.get("content");
    if (key && content !== undefined && !tags.has(key)) tags.set(key, decodeText(content));
  }
  return tags;
}

/** What kind of page this is, from its content type, address and og:type. */
function pageType(contentType: string, url: URL, ogType: string): PageDetails["type"] {
  const ct = contentType.toLowerCase();
  if (ct.startsWith("application/pdf")) return "pdf";
  if (ct.startsWith("image/")) return "image";
  if (ct.startsWith("video/")) return "video";
  const host = url.hostname.replace(/^www\./, "");
  if (host === "reddit.com" || host.endsWith(".reddit.com") || host === "redd.it") return "reddit";
  if (ogType.startsWith("video")) return "video";
  if (ogType === "article") return "article";
  return "other";
}

export function extractDetails(html: string, finalUrl: string, contentType: string): PageDetails {
  const url = new URL(finalUrl);
  const meta = metaTags(html);
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
  return {
    title: meta.get("og:title") || meta.get("twitter:title") || decodeText(titleTag),
    description:
      meta.get("og:description") ||
      meta.get("description") ||
      meta.get("twitter:description") ||
      "",
    siteName: meta.get("og:site_name") || url.hostname.replace(/^www\./, ""),
    type: pageType(contentType, url, meta.get("og:type") ?? ""),
  };
}

/**
 * Video sites hide their details from simple page readers (consent pages,
 * huge pages), so they are asked through oEmbed, their official
 * "describe this link" address. Null for every other site.
 */
export function oembedAddress(link: string): string | null {
  const url = new URL(link);
  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, "");
  const page = encodeURIComponent(link);
  if (host === "youtube.com" || host === "youtu.be") {
    return `https://www.youtube.com/oembed?format=json&url=${page}`;
  }
  if (host === "vimeo.com") return `https://vimeo.com/api/oembed.json?url=${page}`;
  return null;
}

/** Reads an oEmbed answer. Throws if it isn't one, so the job tries again later. */
export function detailsFromOembed(json: string, link: string): PageDetails {
  const data = JSON.parse(json) as Record<string, unknown>;
  const text = (key: string) => (typeof data[key] === "string" ? decodeText(data[key]) : "");
  if (!text("title")) throw new Error("The video site sent no title");
  return {
    title: text("title"),
    description: "",
    siteName: text("provider_name") || new URL(link).hostname.replace(/^www\./, ""),
    type: "video",
  };
}
