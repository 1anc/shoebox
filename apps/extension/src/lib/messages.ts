/**
 * Messages between the popup, the background and the helper on Shoebox's
 * connect page. The connect page's side is in apps/web/app/extension/connect.
 */

/** The popup opens a port to the background, and asks it to save the tab. */
export type PopupRequest =
  /** `tabId` only in the browser tests, where the popup is opened as a tab of its own. */
  { type: "save-tab"; tabId?: number };

/**
 * What the popup tells the background about its save. These are one-off
 * messages, not port messages: Vivaldi can stop the background while the
 * popup is open, and a one-off message starts it again (bug #132).
 */
export type PopupAction =
  /** The "What caught your eye?" box changed. */
  | { type: "popup-note"; clientSaveId: string; text: string }
  | { type: "popup-done"; clientSaveId: string; text: string }
  /** The ticked categories changed (all of them, not just the change). */
  | { type: "popup-categories"; clientSaveId: string; categoryIds: string[] }
  /** "+ Create" in the picker; answered with `{ id }` or `{ error }`. */
  | { type: "popup-create-category"; clientSaveId: string; name: string; parentId: string | null }
  /** One try at the categories that fit this save; answered with a `GuessTry`. */
  | { type: "popup-guesses"; clientSaveId: string }
  | { type: "popup-cancel"; clientSaveId: string };

/** What the popup shows (spec 2.1 and 2.2). */
export type SaveState =
  | { state: "saving"; title: string; url: string }
  | {
      state: "saved" | "already";
      clientSaveId: string;
      title: string;
      url: string;
      /** When it was first saved (ISO time), for "Already saved · first on …". */
      savedAt: string | null;
      /** The note it already has, when it was saved before. */
      note: string;
      /** The categories it's already in, when it was saved before: they start ticked. */
      categoryIds?: string[];
    }
  /** Shoebox couldn't be reached: kept in the extension and sent once it can be. */
  | { state: "queued"; clientSaveId: string; title: string; url: string }
  /** A browser page, such as vivaldi://settings. */
  | { state: "cannot" }
  | { state: "signed-out" }
  | { state: "error"; message: string };

/** The connect page's message names, shared with apps/web/app/extension/connect/messages.ts. */
export const CONNECT_MESSAGE = "shoebox:connect";
export const CONNECTED_MESSAGE = "shoebox:connected";

/** What the connect page's helper sends the background. */
export type ConnectRequest = { type: "connect-session"; session: unknown };

/** What the Reddit reader in a tab sends the background (spec 3, capture route 1). */
export type RedditCaptured = {
  type: "reddit-captured";
  /** The popup save it belongs to (the bookmark may not be known yet). */
  clientSaveId: string;
  url: string;
  title: string;
  /** Null when the page showed no post. */
  capture: import("@shoebox/core/enrich/reddit-page").RedditCapture | null;
};

/** Sent by the Reddit tab after each round, so the toolbar ring and popup can show progress. */
export type RedditProgress = {
  type: "reddit-progress";
  loaded: number;
  /** What Reddit says the post has; null when the page doesn't say. */
  total: number | null;
  cap: number;
  /** How far through its time limit the capture is, from 0 to 1. */
  timeUsed: number;
};
