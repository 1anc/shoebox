import { newItemFromText } from "@shoebox/core/capture";
import type { LibraryBookmark } from "./types";

/**
 * The row for a bookmark just saved with "+ New", made on the screen from
 * what was typed, so it shows in the list (and "Open it" can open it) the
 * moment the server says it is saved, without waiting for the list to reload
 * (architecture pattern 14, Issue #114). The server's own row replaces it
 * when the list arrives. Mirrors toLibraryBookmark in load.ts.
 */
export function justSavedRow(text: string, id: string, now = new Date()): LibraryBookmark | null {
  const item = newItemFromText(text);
  if (!item) return null;
  return {
    id,
    title: item.title || item.url.replace(/^https?:\/\/(www\.)?/, ""),
    url: item.url,
    site: item.site_name,
    type: item.type === "other" ? "link" : item.type,
    savedAt: now.toISOString(),
    savedVia: "web",
    categories: [],
    tags: [],
    note: item.note || undefined,
    processing: item.processing_state === "pending",
    canFrame: false,
  };
}

/**
 * The list with the rows just saved on top, until the server's list has
 * them. Only in the Library and the Inbox without filters or a search, the
 * places a new bookmark always belongs to.
 */
export function withJustSaved(
  list: LibraryBookmark[],
  justSaved: LibraryBookmark[],
  belongs: boolean,
): LibraryBookmark[] {
  if (!belongs) return list;
  const waiting = justSaved.filter((j) => !list.some((b) => b.id === j.id));
  return waiting.length ? [...waiting, ...list] : list;
}
