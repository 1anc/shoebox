import { createServer, type IncomingMessage, type Server } from "node:http";
import { normalizeLink } from "@shoebox/core/url";

/**
 * A stand-in for Shoebox's web app in the browser tests: the connect page,
 * the /api/extension calls and two ordinary pages. It records every call, so
 * tests can check what the extension sent.
 */
export type Call = {
  method: string;
  path: string;
  /** The address's query, as "?a=b". */
  query: string;
  /** How many bytes were sent (a picture's size). */
  bytes: number;
  body: unknown;
  auth: string;
  cookie: string;
};

export const SESSION = {
  accessToken: "access-1",
  refreshToken: "refresh-1",
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
  email: "owner@example.com",
};

const connectPage = `<!doctype html><title>Connect</title>
<button id="connect">Connect</button><p id="status"></p>
<script>
  window.addEventListener("message", (e) => {
    if (e.data && e.data.type === "shoebox:connected") document.getElementById("status").textContent = "Extension connected";
  });
  document.getElementById("connect").onclick = () =>
    window.postMessage({ type: "shoebox:connect", session: ${JSON.stringify(SESSION)} }, location.origin);
</script>`;

async function readBody(request: IncomingMessage): Promise<{ json: unknown; bytes: number }> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  const raw = Buffer.concat(chunks);
  try {
    return { json: JSON.parse(raw.toString("utf8")), bytes: raw.length };
  } catch {
    return { json: null, bytes: raw.length };
  }
}

export function startFakeShoebox(port: number) {
  const calls: Call[] = [];
  /** Links already in the library, in their duplicate-spotting form. */
  const links = new Set<string>([
    "127.0.0.1/page/old",
    "127.0.0.1/page/broken",
    "127.0.0.1/s/share",
  ]);
  /** Saved links Shoebox couldn't read ("needs details"). */
  const needsDetails = new Set<string>(["127.0.0.1/page/broken", "127.0.0.1/s/share"]);
  let offline = false;
  /** How long the save call takes, like a slow cold start on a preview. */
  let saveDelay = 0;
  /** How long Shoebox takes to say which categories fit a page, and its answer. */
  let guessDelay = 0;
  let guessAnswer: { categories: string[]; settled: boolean } | null = {
    categories: [],
    settled: true,
  };
  let categoryList: { categories: object[]; suggested: string[]; habits?: object } = {
    categories: [
      { id: "cat-recipes", name: "Recipes", parent_id: null, icon: "" },
      { id: "cat-bread", name: "Bread", parent_id: "cat-recipes", icon: "" },
      { id: "cat-travel", name: "Travel", parent_id: null, icon: "" },
    ],
    suggested: ["cat-recipes", "cat-travel"],
  };
  let nextId = 1;
  const ids = new Map<string, string>();

  const server: Server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", `http://127.0.0.1:${port}`);
    const read = request.method === "POST" ? await readBody(request) : { json: null, bytes: 0 };
    const body = read.json;
    const send = (status: number, value: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    if (url.pathname.startsWith("/api/")) {
      calls.push({
        method: request.method ?? "",
        path: url.pathname,
        query: url.search,
        bytes: read.bytes,
        body,
        auth: request.headers.authorization ?? "",
        cookie: request.headers.cookie ?? "",
      });
      if (offline) return request.socket.destroy();
      if (request.headers.authorization !== `Bearer ${SESSION.accessToken}`) {
        return send(401, { error: "signed-out" });
      }
    }
    if (url.pathname.startsWith("/api/extension/category-guesses/")) {
      await new Promise((resolve) => setTimeout(resolve, guessDelay));
      return guessAnswer
        ? send(200, { ok: true, ...guessAnswer })
        : send(500, { error: "No answer" });
    }
    switch (url.pathname) {
      case "/":
        response.writeHead(200, { "content-type": "text/html" });
        return response.end("<title>Shoebox</title><p>Library</p>");
      case "/extension/connect":
        // Like Vercel's sign-in cookie on a preview: the extension's calls must carry it.
        response.writeHead(200, {
          "content-type": "text/html",
          "set-cookie": "preview_pass=yes; Path=/; SameSite=Lax; HttpOnly",
        });
        return response.end(connectPage);
      case "/s/share":
        // Like a Reddit share link: the page lives at another address.
        response.writeHead(301, { location: "/page/post" });
        return response.end();
      case "/page/post":
      case "/page/new":
      case "/page/old":
      case "/page/broken":
        response.writeHead(200, { "content-type": "text/html" });
        return response.end(`<title>Page ${url.pathname.slice(6)}</title><p>Hello</p>`);
      case "/api/extension/links":
        return send(200, { links: [...links], needsDetails: [...needsDetails] });
      case "/api/extension/details": {
        const sent = body as { url: string; startUrl?: string };
        const keys = [sent.startUrl, sent.url].filter(Boolean).map((u) => normalizeLink(u!));
        if (!keys.some((key) => needsDetails.delete(key))) return send(404, { ok: false });
        return send(200, { ok: true, id: "bm-broken" });
      }
      case "/api/extension/save": {
        await new Promise((resolve) => setTimeout(resolve, saveDelay));
        const page = body as { url: string };
        // Shoebox's own duplicate key, so the extension's ✓ matches (Reddit posts too).
        const key = normalizeLink(page.url);
        const already = links.has(key);
        links.add(key);
        // Like Shoebox: a repeat save answers with the same bookmark.
        if (!ids.has(key)) ids.set(key, `bm-${nextId++}`);
        return send(200, {
          ok: true,
          id: ids.get(key),
          already,
          normalizedUrl: key,
          savedAt: "2026-12-01T10:00:00Z",
          note: already ? "An earlier note" : "",
          categoryIds: already ? ["cat-recipes"] : [],
        });
      }
      case "/api/extension/categories":
        if (request.method === "POST") return send(200, { ok: true, id: `cat-${nextId++}` });
        return send(200, { ok: true, ...categoryList });
      case "/api/extension/bookmark-categories":
        return send(200, { ok: true });
      case "/api/extension/note":
      case "/api/extension/cancel":
        return send(200, { ok: true, noteAdded: true });
      case "/api/extension/reddit-image":
        return send(200, { ok: true, position: 1, already: false });
      case "/api/extension/reddit": {
        const sent = (body as { capture?: { comments?: unknown[] } } | null)?.capture?.comments;
        return send(200, { ok: true, commentsSaved: sent?.length ?? 0, linksAdded: 0 });
      }
      default:
        response.writeHead(404);
        response.end();
    }
  });
  server.listen(port, "127.0.0.1");
  return {
    calls,
    links,
    setOffline: (value: boolean) => (offline = value),
    setSaveDelay: (ms: number) => (saveDelay = ms),
    setCategories: (list: typeof categoryList) => (categoryList = list),
    /** What fits a page, after this long; null when Shoebox can't say. */
    setGuesses: (answer: typeof guessAnswer, delay = 0) => {
      guessAnswer = answer;
      guessDelay = delay;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}
