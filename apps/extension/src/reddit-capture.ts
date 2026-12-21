/**
 * Put into an open Reddit post tab after it's saved (spec 3, capture route 1).
 * It opens the post's hidden "more replies" pieces the way clicking them
 * would, so Reddit's own page loads them (shared with the phone:
 * @shoebox/core/enrich/reddit-open), then reads the post and its comments
 * and hands them to the background, which sends them to Shoebox.
 */
import { openWholeThread } from "@shoebox/core/enrich/reddit-open";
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

export async function captureOpenPost(options: CaptureOptions): Promise<void> {
  await openWholeThread(document, {
    cap: options.cap,
    timeLimitMs: options.timeLimitMs,
    roundMs: options.roundMs,
    onRound: (progress) => {
      const message: RedditProgress = { type: "reddit-progress", ...progress };
      // Only a progress hint: a background that's asleep just misses one.
      chrome.runtime.sendMessage(message).catch(() => {});
    },
  });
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
