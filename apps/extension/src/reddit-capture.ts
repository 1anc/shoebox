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
 * (seen Dec 19; Phase 0 saw the same after ~25 quick requests), so only a
 * couple are opened each round.
 */
const PER_ROUND = 2;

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

/** Opens up to `PER_ROUND` hidden pieces. Returns how many it opened. */
function openHiddenReplies(): number {
  const next = hiddenReplies().slice(0, PER_ROUND);
  for (const piece of next) {
    piece.dataset[CLICKED] = "1";
    const target =
      piece.localName === "faceplate-partial" ? (piece.querySelector("button") ?? piece) : piece;
    target.click();
  }
  return next.length;
}

const commentCount = () => document.querySelectorAll("shreddit-comment").length;
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** What Reddit says the post has, from the post's own element. */
function redditTotal(): number | null {
  const value = Number(document.querySelector("shreddit-post")?.getAttribute("comment-count"));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function tellProgress(options: CaptureOptions) {
  const message: RedditProgress = {
    type: "reddit-progress",
    loaded: Math.min(commentCount(), options.cap),
    total: redditTotal(),
    cap: options.cap,
  };
  // Only a progress hint: a background that's asleep just misses one.
  chrome.runtime.sendMessage(message).catch(() => {});
}

export async function captureOpenPost(options: CaptureOptions): Promise<void> {
  const started = Date.now();
  tellProgress(options);
  let quietRounds = 0;
  let last = commentCount();
  while (commentCount() < options.cap && Date.now() - started < options.timeLimitMs) {
    const clicked = openHiddenReplies();
    await wait(options.roundMs);
    const now = commentCount();
    quietRounds = clicked === 0 && now === last ? quietRounds + 1 : 0;
    tellProgress(options);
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
