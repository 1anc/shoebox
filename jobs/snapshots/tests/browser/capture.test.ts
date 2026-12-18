/**
 * SNAP-1 and the copy rules (spec 8.3), with a real headless browser and a
 * small site on this computer that is switched off before the copy is opened.
 * Run with `pnpm --filter @shoebox/job-snapshots test:browser`.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser } from "playwright";
import { captureCopy } from "../../capture";

// A 2×2 red PNG.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DAwMDAxMDAAAAJ/wEB2ohH4gAAAABJRU5ErkJggg==",
  "base64",
);
const BIG = Buffer.concat([PNG, Buffer.alloc(300_000)]);

const PAGE = `<!doctype html><html lang="en"><head>
<meta charset="utf-8"><title>Keeping a starter alive</title>
<link rel="stylesheet" href="/style.css">
<base href="/elsewhere/">
<meta http-equiv="refresh" content="600;url=/elsewhere">
</head><body>
<h1 id="title" onclick="alert(1)">Keeping a starter alive</h1>
<p class="intro">Feed it weekly and keep it cool.</p>
<img id="pic" src="/pic.png" alt="Starter">
<a id="rel" href="/next">Next</a> <a id="js" href="javascript:alert(1)">Bad</a>
<iframe src="/embed"></iframe>
<noscript>Please turn on JavaScript</noscript>
<starter-card></starter-card>
<div style="height:3000px"></div>
<img id="lazy" loading="lazy" src="/lazy.png" alt="Lazy">
<img id="big" src="/big.png" alt="Big">
<script>
  document.body.insertAdjacentHTML("beforeend", '<p id="added">Added by script</p>');
  const s = document.createElement("style"); document.head.append(s);
  s.sheet.insertRule("#added { color: rgb(0, 0, 255); }");
  customElements.define("starter-card", class extends HTMLElement {
    connectedCallback() {
      this.attachShadow({ mode: "open" }).innerHTML = '<style>b { color: rgb(0, 128, 0); }</style><b id="inner">Inside a web component</b>';
    }
  });
</script>
</body></html>`;

const CSS = `@import url("/more.css");
.intro { color: rgb(255, 0, 0); background-image: url("bg.png"); }`;
const MORE_CSS = `h1 { letter-spacing: 3px; }`;

let server: Server;
let base: string;
let browser: Browser;

beforeAll(async () => {
  server = createServer((req, res) => {
    const files: Record<string, [string, string | Buffer]> = {
      "/page": ["text/html; charset=utf-8", PAGE],
      "/embed": ["text/html", "<p>embed</p>"],
      "/style.css": ["text/css", CSS],
      "/more.css": ["text/css", MORE_CSS],
      "/pic.png": ["image/png", PNG],
      "/lazy.png": ["image/png", PNG],
      "/bg.png": ["image/png", PNG],
      "/big.png": ["image/png", BIG],
      "/file.pdf": ["application/pdf", "%PDF-1.4"],
    };
    const file = files[req.url ?? ""];
    if (!file) {
      res.writeHead(404).end("Not found");
      return;
    }
    res.writeHead(200, { "content-type": file[0] }).end(file[1]);
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  server?.close();
});

/** Opens a copy with every network request refused, as if each site were gone. */
async function openOffline(html: string) {
  const context = await browser.newContext();
  await context.route("**/*", (route) => route.abort());
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setContent(html, { waitUntil: "load" });
  return { page, errors, close: () => context.close() };
}

describe("saved copies (spec 8.3)", () => {
  let html = "";

  it("makes one self-contained file of the page", async () => {
    const result = await captureCopy(browser, `${base}/page`, {
      allowPrivateNetwork: true,
      budgetBytes: 200_000,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    html = result.html;
    expect(result.title).toBe("Keeping a starter alive");
    // The big picture doesn't fit the budget; the rest do.
    expect(result.resourcesLeftOut).toBe(1);
    expect(html).not.toMatch(
      /<script|<iframe|<noscript|<base|http-equiv="refresh"|onclick|javascript:/i,
    );
    expect(html).toContain(`Embedded content: ${base}/embed`);
  });

  it("SNAP-1: opens and looks right after the site is gone", async () => {
    await new Promise((done) => server.close(done));
    const { page, errors, close } = await openOffline(html);
    try {
      await expect(page.locator("#title").innerText()).resolves.toBe("Keeping a starter alive");
      // Changes made by the page's scripts are kept.
      await expect(page.locator("#added").innerText()).resolves.toBe("Added by script");
      // Pictures, including the lazy one at the bottom, come from inside the file.
      for (const id of ["#pic", "#lazy"]) {
        expect(await page.locator(id).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(
          2,
        );
      }
      expect(await page.locator("#big").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(
        0,
      );
      // Styles from the stylesheet, an @import inside it, and script-made rules.
      const style = (sel: string, prop: string) =>
        page.locator(sel).evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
      await expect(style(".intro", "color")).resolves.toBe("rgb(255, 0, 0)");
      await expect(style(".intro", "background-image")).resolves.toMatch(/^url\("data:image\/png/);
      await expect(style("h1", "letter-spacing")).resolves.toBe("3px");
      await expect(style("#added", "color")).resolves.toBe("rgb(0, 0, 255)");
      // The web component's content is there, with its own style.
      await expect(page.locator("#inner").innerText()).resolves.toBe("Inside a web component");
      await expect(style("#inner", "color")).resolves.toBe("rgb(0, 128, 0)");
      // Links point at the original site and open outside.
      await expect(page.locator("#rel").getAttribute("href")).resolves.toBe(`${base}/next`);
      await expect(page.locator("#rel").getAttribute("target")).resolves.toBe("_blank");
      expect(errors).toEqual([]);
    } finally {
      await close();
    }
  });

  it("never runs a script, even one slipped into the file", async () => {
    const tampered = html.replace("</body>", "<script>document.title='ran'</script></body>");
    const { page, close } = await openOffline(tampered);
    try {
      await expect(page.title()).resolves.toBe("Keeping a starter alive");
    } finally {
      await close();
    }
  });
});

describe("pages that can't be copied", () => {
  let other: Server;
  let url: string;
  beforeAll(async () => {
    other = createServer((req, res) => {
      if (req.url === "/file.pdf")
        res.writeHead(200, { "content-type": "application/pdf" }).end("%PDF-1.4");
      else if (req.url === "/busy") res.writeHead(503).end("busy");
      else res.writeHead(404).end("Not found");
    });
    await new Promise<void>((done) => other.listen(0, "127.0.0.1", done));
    url = `http://127.0.0.1:${(other.address() as AddressInfo).port}`;
  });
  afterAll(() => other.close());

  it("refuses private network addresses", async () => {
    await expect(captureCopy(browser, `${url}/page`)).resolves.toMatchObject({
      ok: false,
      final: true,
    });
  });

  it("gives up at once on a missing page", async () => {
    await expect(
      captureCopy(browser, `${url}/gone`, { allowPrivateNetwork: true }),
    ).resolves.toEqual({
      ok: false,
      error: "The page is gone (not found)",
      final: true,
    });
  });

  it("tries again later when the site has an error", async () => {
    const result = await captureCopy(browser, `${url}/busy`, { allowPrivateNetwork: true });
    expect(result).toEqual({ ok: false, error: "The site answered with error 503" });
  });

  it("leaves files such as PDFs for later", async () => {
    const result = await captureCopy(browser, `${url}/file.pdf`, { allowPrivateNetwork: true });
    expect(result).toMatchObject({ ok: false, final: true });
  });
});
