/**
 * Makes one saved copy (spec 8.3): opens the page in a headless browser,
 * waits for it to settle, scrolls to load lazy pictures, and writes one
 * self-contained HTML file with no scripts. Pictures, stylesheets and fonts
 * are put inside the file, up to a size budget, so the copy still opens when
 * the site is gone (SNAP-1).
 */
import type { APIRequestContext, Browser, BrowserContext } from "playwright";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPrivateAddress } from "@shoebox/core/enrich/fetch-page";
import { serializePage } from "./serialize";

export type CaptureOptions = {
  /** Most bytes of pictures, stylesheets and fonts put inside one copy. */
  budgetBytes?: number;
  /** Only for tests on this computer: allow local addresses. */
  allowPrivateNetwork?: boolean;
};

export type Capture =
  | { ok: true; html: string; title: string; resourcesKept: number; resourcesLeftOut: number }
  | { ok: false; error: string; final?: boolean };

export const DEFAULT_BUDGET = 3 * 1024 * 1024;
const PAGE_TIMEOUT_MS = 30_000;
const SETTLE_MS = 5_000;
const SCROLL_STEPS = 8;
const MAX_RESOURCE_BYTES = 2 * 1024 * 1024;
const MAX_HTML_BYTES = 8 * 1024 * 1024;

/** A small page that says "blocked" instead of showing the post. */
const BLOCK_SIGNS =
  /blocked by network security|whoa there|you've been blocked|too many requests|prove you're human|verify you are human|access denied/i;

/** The Content-Security-Policy inside every copy: no scripts, no outside requests. */
export const COPY_POLICY =
  "default-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src data:; media-src data:; form-action 'none'; base-uri 'none'";

export async function captureCopy(
  browser: Browser,
  link: string,
  options: CaptureOptions = {},
): Promise<Capture> {
  const allowed = addressGuard(options.allowPrivateNetwork ?? false);
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "en-GB",
    serviceWorkers: "block",
    acceptDownloads: false,
  });
  try {
    return await capture(context, link, allowed, options.budgetBytes ?? DEFAULT_BUDGET);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/Timeout/i.test(message)) return { ok: false, error: "The page took too long to open" };
    if (/Download is starting/i.test(message)) {
      return {
        ok: false,
        error: "Not a web page (a file); copies of files come later",
        final: true,
      };
    }
    return { ok: false, error: `The page couldn't be opened: ${message.split("\n")[0]}` };
  } finally {
    await context.close();
  }
}

async function capture(
  context: BrowserContext,
  link: string,
  allowed: (url: string) => Promise<boolean>,
  budget: number,
): Promise<Capture> {
  // Every request the page makes is checked, also after redirects (pattern 11).
  await context.route("**/*", async (route) => {
    if (await allowed(route.request().url())) await route.continue();
    else await route.abort("blockedbyclient");
  });
  if (!(await allowed(link))) {
    return { ok: false, error: "Refused: the link points into a private network", final: true };
  }

  // Keep what the page loads, so most files needn't be fetched twice.
  const loaded = new Map<string, Promise<Buffer | null>>();
  const types = new Map<string, string>();
  const page = await context.newPage();
  page.on("response", (response) => {
    const type = response.request().resourceType();
    if (type === "image" || type === "stylesheet" || type === "font") {
      types.set(response.url(), response.headers()["content-type"] ?? "");
      loaded.set(
        response.url(),
        response.body().then(
          (body) => (body.length <= MAX_RESOURCE_BYTES ? body : null),
          () => null,
        ),
      );
    }
  });

  const response = await page.goto(link, {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  if (!response) return { ok: false, error: "The page didn't answer" };
  const status = response.status();
  if (status === 404 || status === 410)
    return { ok: false, error: "The page is gone (not found)", final: true };
  if (status >= 400) return { ok: false, error: `The site answered with error ${status}` };
  const contentType = (await response.headerValue("content-type")) ?? "";
  if (contentType && !/html|xml/i.test(contentType)) {
    return {
      ok: false,
      error: `Not a web page (${contentType.split(";")[0]}); copies of files come later`,
      final: true,
    };
  }

  await page.waitForLoadState("load", { timeout: SETTLE_MS * 3 }).catch(() => undefined);
  for (let i = 0; i < SCROLL_STEPS; i++) {
    const more = await page.evaluate(() => {
      window.scrollBy(0, window.innerHeight);
      return window.scrollY + window.innerHeight < document.documentElement.scrollHeight;
    });
    await page.waitForTimeout(400);
    if (!more) break;
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForLoadState("networkidle", { timeout: SETTLE_MS }).catch(() => undefined);

  const copy = await page.evaluate(serializePage);
  if (copy.textLength < 400 && BLOCK_SIGNS.test(await page.innerText("body").catch(() => ""))) {
    return { ok: false, error: "The site showed a 'blocked' page instead of the content" };
  }

  const files = await gatherFiles(copy, { loaded, types }, context.request, allowed, budget);
  let html = copy.html.replace(
    /shoebox-res:(\d+):/g,
    (_, n: string) => files.uris.get(Number(n)) ?? "",
  );
  html = withCopyHead(html, page.url(), new Date());
  if (Buffer.byteLength(html) > MAX_HTML_BYTES) {
    return { ok: false, error: "The page is too big to save a copy", final: true };
  }
  return {
    ok: true,
    html,
    title: copy.title,
    resourcesKept: files.kept,
    resourcesLeftOut: files.leftOut,
  };
}

type Files = { uris: Map<number, string>; kept: number; leftOut: number };

/**
 * Turns each token into a data: address. Stylesheets come first (the look
 * matters most), then fonts and pictures in page order, until the budget
 * runs out. Whatever doesn't fit is left out.
 */
async function gatherFiles(
  serialized: { resources: string[]; stylesheets: number[] },
  { loaded, types }: { loaded: Map<string, Promise<Buffer | null>>; types: Map<string, string> },
  request: APIRequestContext,
  allowed: (url: string) => Promise<boolean>,
  budget: number,
): Promise<Files> {
  const resources = [...serialized.resources];
  const uris = new Map<number, string>();
  let used = 0;
  let kept = 0;
  let leftOut = 0;

  const read = async (url: string): Promise<{ body: Buffer; type: string } | null> => {
    const seen = loaded.get(url);
    const body = seen ? await seen : null;
    if (body) return { body, type: typeOf(types.get(url), url, body) };
    if (!(await allowed(url))) return null;
    try {
      const res = await request.get(url, { timeout: 10_000, maxRedirects: 5 });
      if (!res.ok()) return null;
      const fetched = await res.body();
      if (fetched.length > MAX_RESOURCE_BYTES) return null;
      return { body: fetched, type: typeOf(res.headers()["content-type"], url, fetched) };
    } catch {
      return null;
    }
  };
  const tokenFor = (url: string): number => {
    let n = resources.indexOf(url);
    if (n < 0) n = resources.push(url) - 1;
    return n;
  };
  /** Rewrites url(...) and @import in a stylesheet, relative to its own address. */
  const inlineCss = async (css: string, base: string, depth: number): Promise<string> => {
    const imports: string[] = [];
    css = css.replace(
      /@import\s+(?:url\()?\s*['"]?([^'")\s;]+)['"]?\s*\)?([^;]*);/gi,
      (_, href: string) => {
        const url = absoluteUrl(href, base);
        if (url && depth < 2) imports.push(url);
        return "";
      },
    );
    let before = "";
    for (const url of imports) {
      const file = await read(url);
      if (file && isCss(file))
        before += (await inlineCss(file.body.toString("utf8"), url, depth + 1)) + "\n";
    }
    const rewritten = (before + css).replace(
      /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi,
      (whole, _q: string, value: string) => {
        if (value.startsWith("data:") || value.startsWith("#") || value.startsWith("shoebox-res:"))
          return whole;
        const url = absoluteUrl(value, base);
        return url ? `url("shoebox-res:${tokenFor(url)}:")` : "url()";
      },
    );
    return rewritten;
  };

  // 1. Stylesheets, written straight into their <style> placeholders.
  const sheets = new Map<number, string>();
  for (const n of serialized.stylesheets) {
    const url = resources[n]!;
    const file = await read(url);
    if (!file || !isCss(file)) continue;
    const css = await inlineCss(file.body.toString("utf8"), url, 0);
    used += Buffer.byteLength(css);
    sheets.set(n, css);
  }

  // 2. Fonts first (small, and they shape the whole page), then pictures in
  // page order, then background pictures found in the stylesheets.
  const order = resources
    .map((url, n) => ({ url, n }))
    .filter(({ n }) => !serialized.stylesheets.includes(n));
  order.sort((a, b) => Number(isFont(b.url)) - Number(isFont(a.url)));
  for (const { url, n } of order) {
    const file = await read(url);
    if (!file || used + file.body.length > budget || !isSafeType(file.type)) {
      leftOut++;
      continue;
    }
    used += file.body.length;
    kept++;
    uris.set(n, `data:${file.type.split(";")[0]};base64,${file.body.toString("base64")}`);
  }

  // Stylesheets go in as text: their placeholder was a CSS comment.
  for (const [n, css] of sheets) {
    const withFiles = css.replace(
      /shoebox-res:(\d+):/g,
      (_, m: string) => uris.get(Number(m)) ?? "",
    );
    uris.set(n, `*/${withFiles.replace(/<\/style/gi, "<\\/style")}/*`);
  }
  return { uris, kept, leftOut };
}

/** Puts the character set, the no-scripts policy and the source first in <head>. */
export function withCopyHead(html: string, source: string, capturedAt: Date): string {
  const head =
    `<meta charset="utf-8">` +
    `<meta http-equiv="Content-Security-Policy" content="${COPY_POLICY}">` +
    `<meta name="shoebox-source" content="${escapeAttr(source)}">` +
    `<meta name="shoebox-captured" content="${capturedAt.toISOString()}">`;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (tag) => tag + head);
  return html.replace(/<html[^>]*>/i, (tag) => `${tag}<head>${head}</head>`);
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

function absoluteUrl(value: string, base: string): string | null {
  try {
    const url = new URL(value.trim(), base);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

/** A stylesheet, not an error page sent in its place. */
function isCss(file: { body: Buffer; type: string }): boolean {
  if (/html/i.test(file.type)) return false;
  return !/^\s*</.test(file.body.toString("utf8", 0, 64));
}

function isFont(url: string): boolean {
  return /\.(woff2?|ttf|otf)(\?|#|$)/i.test(url);
}

/**
 * Only pictures and fonts go inside a copy, never HTML. SVG is fine: a
 * picture or background never runs the scripts inside an SVG.
 */
function isSafeType(type: string): boolean {
  const t = type.split(";")[0]!.trim().toLowerCase();
  return t.startsWith("image/") || t.startsWith("font/") || t === "application/font-woff";
}

/** The type the site sent, unless it is missing or too vague to use. */
function typeOf(sent: string | undefined, url: string, body: Buffer): string {
  const t = (sent ?? "").split(";")[0]!.trim().toLowerCase();
  if (t && t !== "application/octet-stream" && t !== "text/plain" && t !== "binary/octet-stream")
    return t;
  return guessType(url, body);
}

function guessType(url: string, body: Buffer): string {
  const head = body.subarray(0, 12);
  if (head[0] === 0x89 && head.toString("ascii", 1, 4) === "PNG") return "image/png";
  if (head[0] === 0xff && head[1] === 0xd8) return "image/jpeg";
  if (head.toString("ascii", 0, 3) === "GIF") return "image/gif";
  if (head.toString("ascii", 0, 4) === "RIFF" && head.toString("ascii", 8, 12) === "WEBP")
    return "image/webp";
  if (head.toString("ascii", 4, 12).startsWith("ftypavif")) return "image/avif";
  if (head.toString("ascii", 0, 4) === "wOF2") return "font/woff2";
  if (head.toString("ascii", 0, 4) === "wOFF") return "font/woff";
  if (
    /^\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(body.toString("utf8", 0, 512)) ||
    /\.svg(\?|$)/i.test(url)
  ) {
    return "image/svg+xml";
  }
  if (/\.ttf(\?|$)/i.test(url)) return "font/ttf";
  if (/\.otf(\?|$)/i.test(url)) return "font/otf";
  return "application/octet-stream";
}

/** Refuses private and local network addresses (architecture pattern 11). */
function addressGuard(allowPrivate: boolean) {
  const hosts = new Map<string, Promise<boolean>>();
  return async (raw: string): Promise<boolean> => {
    if (raw.startsWith("data:") || raw.startsWith("blob:")) return true;
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      return false;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return false;
    if (allowPrivate) return true;
    const host = url.hostname.replace(/^\[|\]$/g, "");
    let verdict = hosts.get(host);
    if (!verdict) {
      verdict = (async () => {
        try {
          const addresses = isIP(host)
            ? [host]
            : (await lookup(host, { all: true })).map((a) => a.address);
          return addresses.length > 0 && !addresses.some(isPrivateAddress);
        } catch {
          return false;
        }
      })();
      hosts.set(host, verdict);
    }
    return verdict;
  };
}
