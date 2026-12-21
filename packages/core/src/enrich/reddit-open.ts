/**
 * Opens a Reddit post's hidden "more replies" and "more comments" pieces on
 * Reddit's own page, the way tapping them would, so the page loads them
 * (spec 3, capture routes 1 and 2). It runs where the page is open: in the
 * Vivaldi extension's tab and in the phone's hidden browser. So it uses only
 * the browser's DOM, never Node. The same clicking worked in Phase 0 on the
 * phone (decisions, 2026-12-18).
 *
 * It never scrolls the page, and stops at the comment cap, at the time
 * limit, when Reddit says it's rate limited, or when nothing new has loaded
 * for a few rounds. Reading the comments afterwards is readRedditPage's job.
 */

export type OpenThreadOptions = {
  /** Spec 3: starts at 1,000 comments. */
  cap: number;
  timeLimitMs: number;
  roundMs: number;
  /** Called at the start and after each round, for progress shown to the owner. */
  onRound?: (progress: OpenThreadProgress) => void;
};

export type OpenThreadProgress = {
  /** Comments on the page so far, at most the cap. */
  loaded: number;
  /** What Reddit says the post has; null when the page doesn't say. */
  total: number | null;
  cap: number;
  /** Share of the time limit used, 0 to 1. */
  timeUsed: number;
};

/**
 * How many of Reddit's hidden pieces to open each round. Opening too many at
 * once makes Reddit answer "You've been rate limited" (bug #83), and one
 * fixed slow pace takes minutes on a big thread. So the pace speeds up while
 * Reddit keeps answering and halves, with a longer pause, as soon as a piece
 * it was asked for doesn't load.
 */
export class Pace {
  perRound = 2;
  /** Extra wait before the next round, after Reddit stopped answering. */
  pauseMs = 0;

  constructor(
    // 6 a round got "Your request has been rate limited" near the end of a
    // minute on a 7,623-comment post (Dec 20), so 4 at most.
    private readonly most = 4,
    private readonly longestPauseMs = 10_000,
  ) {}

  /** After a round: how many were opened, and how many of those didn't load. */
  next(opened: number, failed: number): void {
    if (failed > 0) {
      this.perRound = Math.max(1, Math.floor(this.perRound / 2));
      this.pauseMs = Math.min(this.longestPauseMs, Math.max(2500, this.pauseMs * 2));
    } else if (opened > 0) {
      this.perRound = Math.min(this.most, this.perRound + 1);
      this.pauseMs = 0;
    }
  }
}

const CLICKED = "sbClicked";
const TRIES = "sbTries";

/** The "more replies" and "more comments" loaders not opened yet, top of the page first. */
function hiddenReplies(doc: Document): HTMLElement[] {
  // Reddit's next page of top-level comments only loads when scrolled to.
  // A tap-to-load copy of it loads without moving the page.
  for (const lazy of doc.querySelectorAll('faceplate-partial[loading="lazy"]')) {
    if (!/more-comments/.test(lazy.getAttribute("src") ?? "")) continue;
    const copy = lazy.cloneNode(true) as Element;
    copy.setAttribute("loading", "action");
    lazy.replaceWith(copy);
  }
  const found: HTMLElement[] = [];
  for (const loader of doc.querySelectorAll<HTMLElement>('faceplate-partial[loading="action"]')) {
    if (!loader.dataset[CLICKED]) found.push(loader);
  }
  for (const button of doc.querySelectorAll<HTMLButtonElement>(
    "shreddit-comment-tree button, shreddit-comment button",
  )) {
    // A loader's own button is opened through its loader, never twice.
    if (button.dataset[CLICKED] || button.closest("faceplate-partial")) continue;
    const label = (button.textContent ?? "").trim().toLowerCase();
    if (/^(\d+ )?more repl|view more comments|load more comments/.test(label)) found.push(button);
  }
  return found;
}

/** Opens up to `count` hidden pieces and returns them. */
function openHiddenReplies(doc: Document, count: number): HTMLElement[] {
  const next = hiddenReplies(doc).slice(0, count);
  for (const piece of next) {
    piece.dataset[CLICKED] = "1";
    const target =
      piece.localName === "faceplate-partial" ? (piece.querySelector("button") ?? piece) : piece;
    target.click();
  }
  return next;
}

/**
 * Pieces Reddit didn't answer: a loader that loads replaces itself with the
 * replies, so one still on the page after the round failed. It's un-marked
 * so a later, slower round tries it once more (never more, so a loader that
 * stays for another reason isn't clicked over and over).
 */
function notLoaded(opened: HTMLElement[]): number {
  let failed = 0;
  for (const piece of opened) {
    if (piece.localName !== "faceplate-partial" || !piece.isConnected) continue;
    failed += 1;
    if (piece.dataset[TRIES]) continue;
    piece.dataset[TRIES] = "1";
    delete piece.dataset[CLICKED];
  }
  return failed;
}

const RATE_LIMITED = /request has been rate.?limited/i;

/**
 * Whether Reddit is showing its "Your request has been rate limited, please
 * take a break" message, in the page or in a pop-up inside one of its
 * components (seen Dec 20). Once it does, opening more only makes the break
 * longer. Text inside the post or a comment doesn't count (people quote
 * it), nor do scripts (Reddit ships its messages' wording in them).
 */
export function redditSaysRateLimited(root: Document | ShadowRoot): boolean {
  const doc = root.ownerDocument ?? (root as Document);
  // 4 is NodeFilter.SHOW_TEXT, written out so this also runs outside a browser (tests).
  const walker = doc.createTreeWalker(root, 4);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    if (!RATE_LIMITED.test(text.textContent ?? "")) continue;
    // Page scripts and templates carry the wording without showing it.
    const shown = !text.parentElement?.closest("script, style, template, noscript");
    if (shown && !text.parentElement?.closest("shreddit-comment, shreddit-post")) return true;
  }
  for (const element of root.querySelectorAll("*")) {
    if (element.shadowRoot && redditSaysRateLimited(element.shadowRoot)) return true;
  }
  return false;
}

const commentCount = (doc: Document) => doc.querySelectorAll("shreddit-comment").length;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** What Reddit says the post has, from the post's own element. */
function redditTotal(doc: Document): number | null {
  const value = Number(doc.querySelector("shreddit-post")?.getAttribute("comment-count"));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Opens the thread's hidden pieces until a stop reason is reached. */
export async function openWholeThread(doc: Document, options: OpenThreadOptions): Promise<void> {
  const started = Date.now();
  const pace = new Pace();
  const tell = () =>
    options.onRound?.({
      loaded: Math.min(commentCount(doc), options.cap),
      total: redditTotal(doc),
      cap: options.cap,
      timeUsed: Math.min(1, (Date.now() - started) / options.timeLimitMs),
    });
  tell();
  let quietRounds = 0;
  let last = commentCount(doc);
  while (commentCount(doc) < options.cap && Date.now() - started < options.timeLimitMs) {
    if (redditSaysRateLimited(doc)) break;
    const opened = openHiddenReplies(doc, pace.perRound);
    await wait(options.roundMs);
    // Reddit said stop: keep what has loaded.
    if (redditSaysRateLimited(doc)) break;
    const failed = notLoaded(opened);
    pace.next(opened.length - failed, failed);
    if (pace.pauseMs > 0) await wait(pace.pauseMs);
    const now = commentCount(doc);
    quietRounds = opened.length === 0 && now === last ? quietRounds + 1 : 0;
    tell();
    last = now;
    if (quietRounds >= 3) break;
  }
}
