import type { LibraryBookmark } from "./types";

/**
 * Narrows the bookmarks already on screen the moment someone types, before
 * the server's search answers. Every typed word must appear somewhere in the
 * title, description, note, link or site. This is only a stand-in: the server's full-text
 * search (spec 5) replaces it as soon as its results arrive.
 */
export function quickFilter(bookmarks: LibraryBookmark[], typed: string): LibraryBookmark[] {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return bookmarks;
  return bookmarks.filter((b) => {
    const text = [b.title, b.description ?? "", b.note ?? "", b.url, b.site]
      .join(" ")
      .toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
