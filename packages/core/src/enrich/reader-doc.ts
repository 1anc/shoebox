/**
 * The Reader document (spec 6.1, Reader tab): a saved page's clean text as a
 * short list of plain blocks. It is stored as JSON (architecture pattern 8)
 * and drawn by the app's own components, so no page HTML is ever put on
 * screen (pattern 11). Anything that isn't one of these blocks is dropped
 * when the page is read, and again by `parseReaderDoc` when it is loaded.
 */

/** A run of text, optionally a link or styled. */
export type ReaderInline = {
  text: string;
  /** Only http and https links are kept. */
  href?: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
};

export type ReaderBlock =
  | { kind: "paragraph"; content: ReaderInline[] }
  | { kind: "heading"; level: 2 | 3 | 4; content: ReaderInline[] }
  | { kind: "list"; ordered: boolean; items: ReaderInline[][] }
  | { kind: "quote"; content: ReaderInline[] }
  | { kind: "code"; text: string }
  | { kind: "image"; src: string; alt: string; caption?: string }
  | { kind: "rule" };

export type ReaderDoc = {
  /** Bumped when the shape changes, so old files can be read again. */
  version: 1;
  title: string;
  byline?: string;
  /** When the page says it was published, as an ISO date. */
  publishedAt?: string;
  /** The page's address after redirects; relative links were resolved against it. */
  url: string;
  wordCount: number;
  blocks: ReaderBlock[];
};

/** Words read per minute, for "N min read". */
const WORDS_PER_MINUTE = 200;

export function readingMinutes(wordCount: number): number {
  return Math.max(1, Math.round(wordCount / WORDS_PER_MINUTE));
}

/** Keeps a link only if it is a full http or https address. */
export function safeHref(href: unknown, base?: string): string | undefined {
  if (typeof href !== "string" || !href.trim()) return undefined;
  try {
    const url = new URL(href.trim(), base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

function parseInlines(v: unknown): ReaderInline[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((r): ReaderInline[] => {
    if (!isObject(r) || typeof r.text !== "string" || !r.text) return [];
    const out: ReaderInline = { text: r.text };
    const href = safeHref(r.href);
    if (href) out.href = href;
    if (r.bold === true) out.bold = true;
    if (r.italic === true) out.italic = true;
    if (r.code === true) out.code = true;
    return [out];
  });
}

function parseBlock(v: unknown): ReaderBlock | null {
  if (!isObject(v)) return null;
  switch (v.kind) {
    case "paragraph":
    case "quote": {
      const content = parseInlines(v.content);
      return content.length ? { kind: v.kind, content } : null;
    }
    case "heading": {
      const content = parseInlines(v.content);
      const level = v.level === 3 || v.level === 4 ? v.level : 2;
      return content.length ? { kind: "heading", level, content } : null;
    }
    case "list": {
      const items = Array.isArray(v.items) ? v.items.map(parseInlines).filter((i) => i.length) : [];
      return items.length ? { kind: "list", ordered: v.ordered === true, items } : null;
    }
    case "code": {
      const text = str(v.text);
      return text ? { kind: "code", text } : null;
    }
    case "image": {
      const src = safeHref(v.src);
      if (!src) return null;
      const caption = str(v.caption);
      return { kind: "image", src, alt: str(v.alt) ?? "", ...(caption ? { caption } : {}) };
    }
    case "rule":
      return { kind: "rule" };
    default:
      return null;
  }
}

/**
 * Reads a stored Reader document, keeping only what the shape allows.
 * Returns null when the file isn't a Reader document at all.
 */
export function parseReaderDoc(json: unknown): ReaderDoc | null {
  if (!isObject(json) || json.version !== 1 || !Array.isArray(json.blocks)) return null;
  const blocks = json.blocks.map(parseBlock).filter((b): b is ReaderBlock => b !== null);
  if (!blocks.length) return null;
  const byline = str(json.byline)?.trim();
  const publishedAt = str(json.publishedAt);
  return {
    version: 1,
    title: str(json.title)?.trim() ?? "",
    ...(byline ? { byline } : {}),
    ...(publishedAt && !Number.isNaN(Date.parse(publishedAt)) ? { publishedAt } : {}),
    url: safeHref(json.url) ?? "",
    wordCount: typeof json.wordCount === "number" && json.wordCount > 0 ? json.wordCount : 0,
    blocks,
  };
}
