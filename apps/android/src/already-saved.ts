import { newItemFromShare } from "@shoebox/core/capture";

/**
 * "Already saved" on the save sheet (spec 2.1, SAVE-4). The phone keeps a copy
 * of the saved links (LinkCache.java, from /api/phone/links), and the sheet
 * checks the share against it, so the banner shows at once, even offline.
 */

/** One saved link, as the phone keeps it (apps/web/lib/phone/links.ts). */
export type SavedLink = {
  key: string;
  id: string;
  savedAt: string;
  saves: number;
  categories: string[];
  note: string;
};

/** The duplicate-spotting key of what was shared, the same way Shoebox makes it; null for a note. */
export function shareKey(text: string, subject: string): string | null {
  const item = newItemFromShare(text, subject);
  return item && item.type !== "note" && item.normalized_url ? item.normalized_url : null;
}

/** What was shared, as Shoebox will save it, for guessing its categories (spec 2.1). */
export function sharedPage(text: string, subject: string): { url: string; title: string } | null {
  const item = newItemFromShare(text, subject);
  return item && { url: item.url, title: item.title };
}

/** "3 Mar", or "3 Mar 2025" when it isn't this year, in the phone's own time. */
export function dayText(iso: string, now: Date = new Date(), timeZone?: string): string {
  const at = new Date(iso);
  const year = (d: Date) =>
    new Intl.DateTimeFormat("en-GB", { year: "numeric", timeZone }).format(d);
  return at.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: year(at) === year(now) ? undefined : "numeric",
    timeZone,
  });
}

/** "Already saved · first on 3 Mar 2025 · saved 3 times", counting this save too. */
export function bannerText(link: SavedLink, now: Date = new Date(), timeZone?: string): string {
  return `Already saved · first on ${dayText(link.savedAt, now, timeZone)} · saved ${link.saves + 1} times`;
}

/** Today's date for the dated line above the sheet's text in the note: "18 Dec 2026". */
export function todayText(now: Date = new Date(), timeZone?: string): string {
  return now.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  });
}

/** A save still waiting on the phone to upload (SaveQueue.java). */
export type WaitingSave = {
  text: string;
  subject: string;
  createdAt: number;
  categories: string[];
  note: string;
};

/**
 * A link shared earlier that hasn't reached Shoebox yet (offline) counts as
 * saved too. It has no bookmark id yet, so the banner can't open it.
 */
export function waitingMatch(key: string, waiting: WaitingSave[]): SavedLink | null {
  const same = waiting.filter((w) => shareKey(w.text, w.subject) === key);
  if (!same.length) return null;
  const first = same.reduce((a, b) => (a.createdAt <= b.createdAt ? a : b));
  return {
    key,
    id: "",
    savedAt: new Date(first.createdAt).toISOString(),
    saves: same.length,
    categories: [...new Set(same.flatMap((w) => w.categories))],
    note: same
      .map((w) => w.note.trim())
      .filter(Boolean)
      .join("\n"),
  };
}
