/**
 * Put into an open Reddit post tab after it's saved (spec 3, capture route 1).
 * It opens the post's hidden "more replies" pieces the way clicking them
 * would, so Reddit's own page loads them, then reads the post and its
 * comments and hands them to the background, which sends them to Shoebox.
 *
 * The same clicking worked in Phase 0 on the phone (decisions, 2026-12-18).
 * It never scrolls the page, and stops at the comment cap, after a minute,
 * or when nothing new has loaded for a few rounds.
 */
import { readRedditPage } from "@shoebox/core/enrich/reddit-page";
import type { RedditCaptured, RedditProgress } from "./lib/messages";
import { Pace } from "./lib/pace";

export type CaptureOptions = {
  /** The popup save this capture belongs to; the background finds its bookmark. */
  clientSaveId: string;
  url: string;
  title: string;
  /** Spec 3: starts at 1,000 comments. */
  cap: number;
  timeLimitMs: number;
  roundMs: number;
};

const CLICKED = "sbClicked";

/**
 * Opening many at once makes Reddit answer "You've been rate limited"
 * (seen Dec 19; Phase 0 saw the same after ~25 quick requests). So it starts
 * with two a round, opens one more each round while Reddit keeps answering,
 * and halves and pauses as soon as a piece doesn't load (lib/pace.ts).
 */

/** The "more replies" and "more comments" loaders not opened yet, top of the page first. */
function hiddenReplies(): HTMLElement[] {
  // Reddit's next page of top-level comments only loads when scrolled to.
  // A tap-to-load copy of it loads without moving the page.
  for (const lazy of document.querySelectorAll('faceplate-partial[loading="lazy"]')) {
    if (!/more-comments/.test(lazy.getAttribute("src") ?? "")) continue;
    const copy = lazy.cloneNode(true) as Element;
    copy.setAttribute("loading", "action");
    lazy.replaceWith(copy);
  }
  const found: HTMLElement[] = [];
  for (const loader of document.querySelectorAll<HTMLElement>(
    'faceplate-partial[loading="action"]',
  )) {
    if (!loader.dataset[CLICKED]) found.push(loader);
  }
  for (const button of document.querySelectorAll<HTMLButtonElement>(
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
function openHiddenReplies(count: number): HTMLElement[] {
  const next = hiddenReplies().slice(0, count);
  for (const piece of next) {
    piece.dataset[CLICKED] = "1";
    const target =
      piece.localName === "faceplate-partial" ? (piece.querySelector("button") ?? piece) : piece;
    target.click();
  }
  return next;
}

const TRIES = "sbTries";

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
export function redditSaysRateLimited(root: Document | ShadowRoot = document): boolean {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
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

const commentCount = () => document.querySelectorAll("shreddit-comment").length;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** What Reddit says the post has, from the post's own element. */
function redditTotal(): number | null {
  const value = Number(document.querySelector("shreddit-post")?.getAttribute("comment-count"));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function tellProgress(options: CaptureOptions, started: number) {
  const message: RedditProgress = {
    type: "reddit-progress",
    loaded: Math.min(commentCount(), options.cap),
    total: redditTotal(),
    cap: options.cap,
    timeUsed: Math.min(1, (Date.now() - started) / options.timeLimitMs),
  };
  // Only a progress hint: a background that's asleep just misses one.
  chrome.runtime.sendMessage(message).catch(() => {});
}

export async function captureOpenPost(options: CaptureOptions): Promise<void> {
  const started = Date.now();
  const pace = new Pace();
  tellProgress(options, started);
  let quietRounds = 0;
  let last = commentCount();
  while (commentCount() < options.cap && Date.now() - started < options.timeLimitMs) {
    if (redditSaysRateLimited()) break;
    const opened = openHiddenReplies(pace.perRound);
    await wait(options.roundMs);
    // Reddit said stop: keep what has loaded and send it.
    if (redditSaysRateLimited()) break;
    const failed = notLoaded(opened);
    pace.next(opened.length - failed, failed);
    if (pace.pauseMs > 0) await wait(pace.pauseMs);
    const now = commentCount();
    quietRounds = opened.length === 0 && now === last ? quietRounds + 1 : 0;
    tellProgress(options, started);
    last = now;
    if (quietRounds >= 3) break;
  }
  const capture = readRedditPage(document);
  if (capture) capture.comments = capture.comments.slice(0, options.cap);
  const message: RedditCaptured = {
    type: "reddit-captured",
    clientSaveId: options.clientSaveId,
    url: options.url,
    title: options.title,
    capture,
  };
  await chrome.runtime.sendMessage(message);
}

// The background calls this after putting the file into the tab.
(globalThis as { shoeboxCaptureReddit?: typeof captureOpenPost }).shoeboxCaptureReddit =
  captureOpenPost;
