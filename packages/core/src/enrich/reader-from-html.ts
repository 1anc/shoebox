/**
 * Turns a saved page's HTML into a Reader document (spec 6.1, Reader tab).
 * Mozilla Readability (the code behind Firefox's reader mode) finds the
 * article; linkedom gives it a DOM on the server. The article is then copied
 * into plain Reader blocks: only text, links, a few styles and pictures are
 * kept, so no page HTML or script ever reaches the screen (pattern 11).
 *
 * Used by the read_page job on the fetched page, and later by the snapshot
 * job on the rendered page when a plain fetch finds no article.
 */
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import { safeHref, type ReaderBlock, type ReaderDoc, type ReaderInline } from "./reader-doc";

export type ReadPage = {
  doc: ReaderDoc;
  /** The article as plain text, for search (stored in R2 as text_key). */
  text: string;
  /** A short summary line for lists and search results. */
  snippet: string;
  language: string | null;
};

/** Fewer words than this is a menu or a login page, not an article. */
const MIN_WORDS = 80;
const SNIPPET_CHARS = 300;

type Styles = Pick<ReaderInline, "bold" | "italic" | "code" | "href">;
// linkedom's DOM types are close to, but not exactly, the browser's.
type El = Element;

const BLOCK_TAGS = new Set([
  "P",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "UL",
  "OL",
  "BLOCKQUOTE",
  "PRE",
  "FIGURE",
  "IMG",
  "PICTURE",
  "HR",
  "TABLE",
  "DIV",
  "SECTION",
  "ARTICLE",
  "MAIN",
  "HEADER",
  "FOOTER",
  "ASIDE",
  "DL",
  "DETAILS",
  "LI",
]);
const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "SVG",
  "CANVAS",
  "FORM",
  "BUTTON",
  "INPUT",
  "SELECT",
  "TEXTAREA",
  "VIDEO",
  "AUDIO",
  "TEMPLATE",
  "NAV",
]);

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const isElement = (n: Node): n is El => n.nodeType === 1;

function sameStyle(a: ReaderInline, b: ReaderInline) {
  return a.href === b.href && a.bold === b.bold && a.italic === b.italic && a.code === b.code;
}

/** Joins neighbouring runs with the same style and trims the ends. */
function tidy(runs: ReaderInline[]): ReaderInline[] {
  const out: ReaderInline[] = [];
  for (const r of runs) {
    const last = out.at(-1);
    if (last && sameStyle(last, r)) last.text += r.text;
    else out.push({ ...r });
  }
  for (const r of out) r.text = r.text.replace(/ *\n */g, "\n").replace(/ {2,}/g, " ");
  if (out[0]) out[0].text = out[0].text.trimStart();
  const end = out.at(-1);
  if (end) end.text = end.text.trimEnd();
  return out.filter((r) => r.text);
}

function imageBlock(img: El, base: string, caption?: string): ReaderBlock | null {
  const w = Number(img.getAttribute("width"));
  const h = Number(img.getAttribute("height"));
  // Tracking pixels and spacers.
  if ((w && w < 3) || (h && h < 3)) return null;
  const raw = img.getAttribute("src") || img.getAttribute("data-src") || "";
  const src = safeHref(raw, base);
  if (!src) return null;
  return {
    kind: "image",
    src,
    alt: img.getAttribute("alt")?.trim() ?? "",
    ...(caption ? { caption } : {}),
  };
}

class Converter {
  blocks: ReaderBlock[] = [];
  private pending: ReaderInline[] = [];
  private base: string;
  constructor(base: string) {
    this.base = base;
  }

  /** Inline content of an element; pictures inside it become blocks after it. */
  private inlines(node: Node, style: Styles, out: ReaderInline[], images: ReaderBlock[]) {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        const text = (child.textContent ?? "").replace(/\s+/g, " ");
        if (text) out.push({ text, ...style });
      } else if (isElement(child)) this.inlineElement(child, style, out, images);
    }
  }

  private inlineElement(el: El, style: Styles, out: ReaderInline[], images: ReaderBlock[]) {
    const tag = el.tagName;
    if (SKIP_TAGS.has(tag)) return;
    if (tag === "BR") out.push({ text: "\n", ...style });
    else if (tag === "IMG") {
      const img = imageBlock(el, this.base);
      if (img) images.push(img);
    } else {
      const next: Styles = { ...style };
      if (tag === "STRONG" || tag === "B") next.bold = true;
      if (tag === "EM" || tag === "I") next.italic = true;
      if (tag === "CODE" || tag === "KBD" || tag === "SAMP") next.code = true;
      if (tag === "A") {
        const href = safeHref(el.getAttribute("href"), this.base);
        if (href) next.href = href;
      }
      this.inlines(el, next, out, images);
    }
  }

  private flush() {
    const content = tidy(this.pending);
    this.pending = [];
    if (content.length) this.blocks.push({ kind: "paragraph", content });
  }

  private textBlock(el: El, make: (content: ReaderInline[]) => ReaderBlock) {
    const runs: ReaderInline[] = [];
    const images: ReaderBlock[] = [];
    this.inlines(el, {}, runs, images);
    const content = tidy(runs);
    if (content.length) this.blocks.push(make(content));
    this.blocks.push(...images);
  }

  private list(el: El) {
    const items: ReaderInline[][] = [];
    const nested: El[] = [];
    for (const li of Array.from(el.children)) {
      if (li.tagName !== "LI") continue;
      const runs: ReaderInline[] = [];
      const images: ReaderBlock[] = [];
      // Nested lists follow as their own list.
      const clone = li.cloneNode(true) as El;
      for (const sub of Array.from(clone.querySelectorAll("ul, ol"))) sub.remove();
      nested.push(...(Array.from(li.querySelectorAll(":scope > ul, :scope > ol")) as El[]));
      this.inlines(clone, {}, runs, images);
      const item = tidy(runs);
      if (item.length) items.push(item);
    }
    if (items.length) this.blocks.push({ kind: "list", ordered: el.tagName === "OL", items });
    for (const sub of nested) this.list(sub);
  }

  walk(node: Node) {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        const text = (child.textContent ?? "").replace(/\s+/g, " ");
        if (text.trim()) this.pending.push({ text });
        continue;
      }
      if (!isElement(child) || SKIP_TAGS.has(child.tagName)) continue;
      const tag = child.tagName;
      if (!BLOCK_TAGS.has(tag)) {
        // Inline content sitting loose in a container.
        const images: ReaderBlock[] = [];
        this.inlineElement(child, {}, this.pending, images);
        if (images.length) {
          this.flush();
          this.blocks.push(...images);
        }
        continue;
      }
      this.flush();
      switch (tag) {
        case "P":
          this.textBlock(child, (content) => ({ kind: "paragraph", content }));
          break;
        case "H1":
        case "H2":
          this.textBlock(child, (content) => ({ kind: "heading", level: 2, content }));
          break;
        case "H3":
          this.textBlock(child, (content) => ({ kind: "heading", level: 3, content }));
          break;
        case "H4":
        case "H5":
        case "H6":
          this.textBlock(child, (content) => ({ kind: "heading", level: 4, content }));
          break;
        case "UL":
        case "OL":
          this.list(child);
          break;
        case "BLOCKQUOTE": {
          const inner = new Converter(this.base);
          inner.walk(child);
          for (const b of inner.done()) {
            this.blocks.push(b.kind === "paragraph" ? { kind: "quote", content: b.content } : b);
          }
          break;
        }
        case "PRE": {
          const text = (child.textContent ?? "").replace(/\s+$/, "");
          if (text.trim()) this.blocks.push({ kind: "code", text });
          break;
        }
        case "IMG": {
          const img = imageBlock(child, this.base);
          if (img) this.blocks.push(img);
          break;
        }
        case "PICTURE":
        case "FIGURE": {
          const img = child.querySelector("img");
          const caption = child
            .querySelector("figcaption")
            ?.textContent?.replace(/\s+/g, " ")
            .trim();
          const block = img ? imageBlock(img, this.base, caption || undefined) : null;
          if (block) this.blocks.push(block);
          else this.walk(child);
          break;
        }
        case "HR":
          this.blocks.push({ kind: "rule" });
          break;
        case "TABLE":
          // Each row as one line; real tables can come later if the owner needs them.
          for (const tr of Array.from(child.querySelectorAll("tr"))) {
            const cells = Array.from(tr.children)
              .map((c) => (c.textContent ?? "").replace(/\s+/g, " ").trim())
              .filter(Boolean);
            if (cells.length)
              this.blocks.push({ kind: "paragraph", content: [{ text: cells.join(" · ") }] });
          }
          break;
        default:
          this.walk(child);
      }
    }
  }

  done(): ReaderBlock[] {
    this.flush();
    // Two rules in a row, or a rule at either end, say nothing.
    return this.blocks.filter(
      (b, i, all) =>
        b.kind !== "rule" || (i > 0 && i < all.length - 1 && all[i - 1]?.kind !== "rule"),
    );
  }
}

/** The article in a page, or null when the page has no readable article. */
export function readerFromHtml(html: string, url: string): ReadPage | null {
  const { document } = parseHTML(html);
  // Readability resolves links against the page's address.
  const base = document.createElement("base");
  base.setAttribute("href", url);
  document.head?.prepend(base);

  const article = new Readability(document as unknown as Document, { keepClasses: false }).parse();
  if (!article?.content) return null;

  const { document: content } = parseHTML(
    `<!doctype html><html><body>${article.content}</body></html>`,
  );
  const converter = new Converter(url);
  converter.walk(content.body as unknown as Node);
  const title = (article.title ?? "").trim();
  const blocks = converter.done();
  // The page often repeats its title as the first heading; Reader shows it once.
  const first = blocks[0];
  const plain = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
  if (
    first?.kind === "heading" &&
    plain(first.content.map((r) => r.text).join("")) === plain(title)
  ) {
    blocks.shift();
  }
  const text = (article.textContent ?? "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();
  const wordCount = words(text);
  if (!blocks.length || wordCount < MIN_WORDS) return null;

  const published = article.publishedTime ? Date.parse(article.publishedTime) : NaN;
  const doc: ReaderDoc = {
    version: 1,
    title,
    ...(article.byline?.trim() ? { byline: article.byline.trim() } : {}),
    ...(Number.isNaN(published) ? {} : { publishedAt: new Date(published).toISOString() }),
    url,
    wordCount,
    blocks,
  };
  const excerpt =
    (article.excerpt ?? "").replace(/\s+/g, " ").trim() || text.slice(0, SNIPPET_CHARS);
  return {
    doc,
    text,
    snippet: excerpt.length > SNIPPET_CHARS ? `${excerpt.slice(0, SNIPPET_CHARS - 1)}…` : excerpt,
    language: article.lang?.trim() || null,
  };
}
