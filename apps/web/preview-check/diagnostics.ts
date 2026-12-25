import { test as base, type BrowserContext, type Page, type Request } from "@playwright/test";

export * from "@playwright/test";

/**
 * What the browser did during a check, printed only when the check fails
 * (Issue #60): server actions, page data loads and prefetches with their timings, page
 * errors, failed requests and console errors. A random failure on staging
 * can't be run again by hand, so this is what tells an app bug (an action
 * that failed, a reload that came back late) from a check that waited too
 * little. Addresses are shown without their query, so no sign-in link or
 * other secret reaches the log.
 */
type Event = { at: number; text: string };

const MAX_EVENTS = 120;

function where(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url.slice(0, 80);
  }
}

function watch(context: BrowserContext, started: number, events: Event[]) {
  const add = (text: string) => {
    events.push({ at: Date.now() - started, text });
    if (events.length > MAX_EVENTS) events.shift();
  };
  const begun = new WeakMap<Request, number>();
  const kind = (request: Request): string | null => {
    const headers = request.headers();
    if (headers["next-action"]) return `action ${headers["next-action"].slice(0, 8)}`;
    if (where(request.url()).startsWith("/api/changes")) return "action";
    // A prefetch is kept and may be shown later instead of a fresh load.
    if (headers["rsc"] === "1") return headers["next-router-prefetch"] ? "prefetch" : "page data";
    return null;
  };
  const onPage = (page: Page) => {
    const tab = context.pages().indexOf(page);
    const label = tab > 0 ? `[tab ${tab}] ` : "";
    page.on("request", (request) => {
      const k = kind(request);
      if (!k) return;
      begun.set(request, Date.now());
      add(`${label}${k} → ${request.method()} ${where(request.url())}`);
    });
    page.on("requestfinished", async (request) => {
      const k = kind(request);
      const response = await request.response().catch(() => null);
      const status = response?.status() ?? 0;
      if (!k && status < 400) return;
      const took = begun.has(request) ? ` in ${Date.now() - begun.get(request)!} ms` : "";
      // A server action that answers { ok: false } failed on the server: show why.
      const body = k?.startsWith("action") ? await response?.text().catch(() => "") : "";
      const said = /"ok":false,"error":"([^"]{0,200})/.exec(body ?? "")?.[1];
      add(
        `${label}${k ?? "request"} ← ${status} ${where(request.url())}${took}` +
          (said ? ` (it said: ${said})` : ""),
      );
    });
    page.on("requestfailed", (request) => {
      add(
        `${label}FAILED ${request.method()} ${where(request.url())}: ${request.failure()?.errorText}`,
      );
    });
    page.on("framenavigated", (frame) => {
      if (frame === page.mainFrame()) add(`${label}page is now ${where(frame.url())}`);
    });
    page.on("pageerror", (error) => add(`${label}PAGE ERROR ${error.message.slice(0, 300)}`));
    page.on("console", (message) => {
      if (message.type() === "error" || message.type() === "warning") {
        add(`${label}console ${message.type()}: ${message.text().slice(0, 300)}`);
      }
    });
  };
  context.pages().forEach(onPage);
  context.on("page", onPage);
}

export const test = base.extend<{ diagnostics: void }>({
  diagnostics: [
    async ({ context }, use, testInfo) => {
      const started = Date.now();
      const events: Event[] = [];
      watch(context, started, events);
      await use();
      if (testInfo.status !== testInfo.expectedStatus) {
        const lines = events.map((e) => `  ${(e.at / 1000).toFixed(1).padStart(6)} s  ${e.text}`);
        const end = ((Date.now() - started) / 1000).toFixed(1);
        console.log(
          `\nWhat the browser did in "${testInfo.title}" (it ended at ${end} s; last ${events.length} events):\n${lines.join("\n")}\n`,
        );
      }
    },
    { auto: true },
  ],
});
