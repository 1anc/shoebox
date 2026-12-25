import { parseLink } from "../url";

/**
 * Category guesses on a device (spec 2.1 and 2.2, Issue #137): the phone's
 * save sheet and the Vivaldi popup. They first guess by themselves, from a
 * small copy of the owner's habits, so something shows at once and offline.
 * Then they ask Shoebox, which also knows the page's words (the database's
 * category_guesses()), until it has read the page. The web app only asks.
 */

/** At most this many categories are offered as fitting a page. */
export const MAX_FITS = 4;

/** The copy a device keeps, from the database's category_habits(). */
export type CategoryHabits = {
  /** For a site or subreddit, how well each category fits it (0 to 10 points). */
  sites: Record<string, Record<string, number>>;
  /** The words of each category's name, one list per part ("Coats, jackets"). */
  names: Record<string, string[][]>;
};

/** The habits from a kept copy, or null for one made before there were any. */
export function readHabits(value: unknown): CategoryHabits | null {
  const v = value as Partial<CategoryHabits> | null | undefined;
  const map = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);
  if (!v || !map(v.sites) || !map(v.names)) return null;
  // Anything else than expected is dropped: a broken copy must never break the sheet.
  const parts = (x: unknown) => Array.isArray(x) && x.every(Array.isArray);
  return {
    sites: Object.fromEntries(Object.entries(v.sites!).filter(([, fits]) => map(fits))),
    names: Object.fromEntries(Object.entries(v.names!).filter(([, name]) => parts(name))),
  };
}

/** The subreddit ("r/homelab") or site of a link; the database's link_place(). */
export function linkPlace(link: string): string {
  const url = parseLink(link);
  if (!url) return "";
  const host = url.hostname.toLowerCase();
  const sub = /(^|\.)reddit\.com$/.test(host) && /^\/r\/([a-z0-9_]+)/i.exec(url.pathname)?.[1];
  return sub ? `r/${sub.toLowerCase()}` : host.replace(/^(www|m|old|new)\./, "");
}

/** The database's word_key(): 'agents' and 'agent' are the same word. */
const wordKey = (word: string) =>
  word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word;

/** The words of the title and the link's path, without parts every page of a site has. */
function pageWords(link: string, title: string): Set<string> {
  let path = (parseLink(link)?.pathname ?? "").replace(/\/(watch|item|en|de)(?=\/|$)/gi, " ");
  try {
    path = decodeURIComponent(path);
  } catch {
    // Not proper escapes: read as it is.
  }
  // A link in the title says nothing: its site and path are read above.
  const said = title.replace(/\b(https?:\/\/|www\.)\S+/gi, " ");
  const words = `${said} ${path}`.toLowerCase().split(/[^\p{L}\p{N}]+/u);
  return new Set(words.filter(Boolean).map(wordKey));
}

/**
 * The categories that fit a page as far as a device can tell, best first:
 * by its site, and by category names in its title or address. Same points and
 * limits as category_guesses() in the database.
 */
export function guessOnDevice(
  page: { url: string; title: string },
  habits: CategoryHabits | null,
): string[] {
  if (!habits) return [];
  const site = linkPlace(page.url);
  // Own keys only: a site could be called "constructor".
  const points = new Map(
    Object.entries(site && Object.hasOwn(habits.sites, site) ? habits.sites[site]! : {}),
  );
  const words = pageWords(page.url, page.title);
  for (const [id, parts] of Object.entries(habits.names)) {
    if (parts.some((part) => part.length && part.every((w) => words.has(w)))) {
      points.set(id, (points.get(id) ?? 0) + 4);
    }
  }
  const ranked = [...points].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  const best = ranked[0]?.[1] ?? 0;
  return ranked
    .filter(([, p], rank) => p >= (rank === 0 ? 1.5 : Math.max(2.5, best / 2)))
    .slice(0, MAX_FITS)
    .map(([id]) => id);
}

/**
 * The guesses already on screen keep their places; later ones join after them.
 * The picker shows the first MAX_FITS that there is room for.
 */
export function joinGuesses(shown: string[], later: string[]): string[] {
  return [...new Set([...shown, ...later])];
}

/** What Shoebox answers for one bookmark (`/api/…/category-guesses/[id]`). */
export type GuessAnswer = {
  categories: string[];
  /** False while Shoebox is still reading the page: asking again may bring more. */
  settled: boolean;
};

/** One try: the answer, or why there is none (the save hasn't arrived yet, or it failed). */
export type GuessTry = GuessAnswer | "unsent" | "failed";

/**
 * `looking` until the last answer; `stopped` when Shoebox couldn't be asked,
 * or the save is taking so long that "looking" would be no news. An answer
 * that comes after all still counts.
 */
export type GuessState = "looking" | "done" | "stopped";

/** How long to wait before asking again while Shoebox reads the page: about 15 s in all. */
const READING_WAITS_MS = [1000, 1500, 2500, 4000, 6000];
/** The save goes out by itself; only a local look every so often, for a minute. */
const UNSENT_WAIT_MS = 500;
const UNSENT_TRIES = 120;
/** After about 10 s, stop saying that it is looking. */
const UNSENT_QUIET = 20;
const FAILED_TRIES = 3;

/**
 * Asks for guesses until Shoebox has read the page, and tells each answer.
 * It never touches the save: it only waits for it. Returns a stop function,
 * for when the sheet closes.
 */
export function followGuesses(
  ask: () => Promise<GuessTry>,
  tell: (state: GuessState, categories?: string[]) => void,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((done) => setTimeout(done, ms)),
): () => void {
  let stopped = false;
  void (async () => {
    let unsent = 0;
    let failed = 0;
    let reading = 0;
    while (!stopped) {
      let answer = await ask().catch(() => "failed" as const);
      // Such as a hotel's Wi-Fi login page instead of Shoebox.
      if (typeof answer === "object" && !Array.isArray(answer.categories)) answer = "failed";
      if (stopped) return;
      if (answer === "unsent") {
        if (++unsent >= UNSENT_TRIES) return tell("stopped");
        if (unsent === UNSENT_QUIET) tell("stopped");
        await sleep(UNSENT_WAIT_MS);
      } else if (answer === "failed") {
        if (++failed >= FAILED_TRIES) return tell("stopped");
        await sleep(READING_WAITS_MS[failed]!);
      } else {
        const wait = READING_WAITS_MS[reading++];
        const last = answer.settled || wait === undefined;
        tell(last ? "done" : "looking", answer.categories);
        if (last) return;
        await sleep(wait);
      }
    }
  })();
  return () => {
    stopped = true;
  };
}
