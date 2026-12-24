import type { GuessTry } from "@shoebox/core/organize/guesses";
import type { SavedLink, WaitingSave } from "./already-saved";

/**
 * The save sheet's line to the phone side (android/.../SaveSheet.java),
 * which puts `ShoeboxSheet` on the page. The sheet is a plain web view, not
 * the Capacitor app, so it opens fast over the app the owner shared from.
 */

export type SheetCategory = { id: string; name: string; parent_id: string | null; icon: string };

export type SheetStart = {
  /** "link" for a bookmark, "note" for text with no link (spec 2.5). */
  kind: "link" | "note";
  /** The title, or the link while the title is unknown. */
  title: string;
  /** False until the app is connected: the save waits on the phone (spec 10). */
  connected: boolean;
  categories: SheetCategory[];
  /** The biggest categories, for a library small enough to show whole. */
  suggested: string[];
  /** What the sheet guesses from by itself (`readHabits`). Missing in an older copy. */
  habits?: unknown;
  /** Whether the phone has a connection right now. */
  online?: boolean;
  /** What was shared, to check against the saved links (already-saved.ts). */
  text?: string;
  subject?: string;
};

export type SheetPicks = {
  categoryIds: string[];
  note: string;
  /** The link was already saved: the phone says "Saved again · Undo". */
  already?: boolean;
  /** Today in the phone's own time, for the dated line in the note. */
  savedOn?: string;
};

type NativeSheet = {
  start(): string;
  /** The saved link with this key, as JSON, or "" when it isn't saved. */
  lookup(key: string): string;
  /** Earlier saves still waiting on the phone to upload, as JSON (WaitingSave[]). */
  waiting?(): string;
  /** Keeps the save and what was picked, then opens this bookmark in the app. */
  open?(bookmarkId: string): void;
  update(picks: string): void;
  done(): void;
  cancel(): void;
  create(name: string, parentId: string, requestId: string): void;
  guesses?(requestId: string): void;
};

declare global {
  interface Window {
    ShoeboxSheet?: NativeSheet;
    shoeboxCreated?: (requestId: string, result: string) => void;
    shoeboxGuessed?: (requestId: string, result: string) => void;
  }
}

const waiting = new Map<string, (result: { id: string } | { error: string }) => void>();
const guessing = new Map<string, (answer: GuessTry) => void>();

export const sheet = {
  start(): SheetStart | null {
    const raw = window.ShoeboxSheet?.start();
    return raw ? (JSON.parse(raw) as SheetStart) : null;
  },
  /** The phone's copy of the saved links, checked at once, even offline (SAVE-4). */
  lookup(key: string): SavedLink | null {
    const raw = window.ShoeboxSheet?.lookup?.(key);
    return raw ? (JSON.parse(raw) as SavedLink) : null;
  },
  /** Earlier saves still waiting on the phone to upload (offline), so they count as saved. */
  waiting(): WaitingSave[] {
    const raw = window.ShoeboxSheet?.waiting?.();
    return raw ? (JSON.parse(raw) as WaitingSave[]) : [];
  },
  /** "Already saved" tapped: keeps this save, then shows the bookmark in Shoebox. */
  open(bookmarkId: string) {
    window.ShoeboxSheet?.open?.(bookmarkId);
  },
  /** Kept on the phone at every change, so Back or a swipe keeps what's picked (SAVE-3). */
  update(picks: SheetPicks) {
    window.ShoeboxSheet?.update(JSON.stringify(picks));
  },
  done() {
    window.ShoeboxSheet?.done();
  },
  cancel() {
    window.ShoeboxSheet?.cancel();
  },
  /** "+ Create": needs a connection, since Shoebox gives the category its id. */
  create(name: string, parentId: string | null): Promise<{ id: string } | { error: string }> {
    const native = window.ShoeboxSheet;
    if (!native) return Promise.resolve({ error: "Can't create categories here." });
    const requestId = Math.random().toString(36).slice(2);
    return new Promise((resolve) => {
      waiting.set(requestId, resolve);
      native.create(name, parentId ?? "", requestId);
    });
  },
  /** One try at the categories that fit this save, for `followGuesses`. */
  guesses(): Promise<GuessTry> {
    const native = window.ShoeboxSheet;
    if (!native?.guesses) return Promise.resolve("failed");
    const requestId = Math.random().toString(36).slice(2);
    return new Promise((resolve) => {
      guessing.set(requestId, resolve);
      native.guesses!(requestId);
    });
  },
};

window.shoeboxCreated = (requestId, result) => {
  waiting.get(requestId)?.(JSON.parse(result) as { id: string } | { error: string });
  waiting.delete(requestId);
};

window.shoeboxGuessed = (requestId, result) => {
  const answer = JSON.parse(result) as {
    none?: "unsent" | "failed";
    categories?: string[];
    settled?: boolean;
  };
  guessing.get(requestId)?.(
    answer.none ?? { categories: answer.categories ?? [], settled: answer.settled ?? true },
  );
  guessing.delete(requestId);
};
