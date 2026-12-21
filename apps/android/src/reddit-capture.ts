/**
 * Put into the phone's hidden browser once it shows a Reddit post (spec 3,
 * capture route 2; RedditWorker.java). It opens the post's hidden replies
 * with the same code as the Vivaldi extension, reads the post and its
 * comments, and leaves the result on the page for the app to pick up.
 *
 * The app polls window.shoeboxRedditResult instead of giving Reddit's page a
 * bridge into the app, so Reddit's own scripts can't call into Shoebox.
 */
import { openWholeThread } from "@shoebox/core/enrich/reddit-open";
import { readRedditPage, type RedditCapture } from "@shoebox/core/enrich/reddit-page";

export type PhoneCaptureResult =
  | { state: "running"; loaded: number; total: number | null }
  | { state: "done"; capture: RedditCapture }
  | { state: "done"; problem: string };

export type PhoneCaptureOptions = { cap: number; timeLimitMs: number; roundMs: number };

type Host = { shoeboxRedditResult?: PhoneCaptureResult };

export async function captureOnPhone(
  doc: Document,
  options: PhoneCaptureOptions,
  host: Host,
): Promise<void> {
  try {
    await openWholeThread(doc, {
      ...options,
      onRound: (p) => {
        host.shoeboxRedditResult = { state: "running", loaded: p.loaded, total: p.total };
      },
    });
    const capture = readRedditPage(doc);
    if (!capture) {
      host.shoeboxRedditResult = { state: "done", problem: "no-post" };
      return;
    }
    capture.comments = capture.comments.slice(0, options.cap);
    host.shoeboxRedditResult = { state: "done", capture };
  } catch {
    // Reddit's page changed under it: reported, so a failure is never silent.
    host.shoeboxRedditResult = { state: "done", problem: "script-error" };
  }
}

// The app calls this after putting the file into the page.
(
  globalThis as { shoeboxCaptureReddit?: (options: PhoneCaptureOptions) => void }
).shoeboxCaptureReddit = (options) => {
  void captureOnPhone(document, options, globalThis as Host);
};
