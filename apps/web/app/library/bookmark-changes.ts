import type { LibraryBookmark } from "./types";

/**
 * A change to the list on screen that the owner just made, shown before the
 * server confirms it (architecture pattern 14).
 * - `set`: new values for one bookmark, such as `{ favorite: true }`. For a
 *   star, `row` is the bookmark itself, for the Favorites list (below).
 * - `hide`: the bookmark leaves this list (Archive, Move to Trash).
 * - `put`: it comes back where it was (Undo), unless it is already there.
 * - `many`: several of these at once, in order (Select many).
 */
export type BookmarkChange =
  | { id: string; set: Partial<LibraryBookmark>; row?: LibraryBookmark }
  | { id: string; hide: true }
  | { put: LibraryBookmark; at: number }
  | { many: BookmarkChange[] };

export function applyBookmarkChange(
  list: LibraryBookmark[],
  change: BookmarkChange,
): LibraryBookmark[] {
  if ("many" in change)
    return change.many.reduce((now, one) => applyBookmarkChange(now, one), list);
  if ("put" in change) {
    if (list.some((b) => b.id === change.put.id)) return list;
    const at = Math.min(Math.max(change.at, 0), list.length);
    return [...list.slice(0, at), change.put, ...list.slice(at)];
  }
  if ("hide" in change) return list.filter((b) => b.id !== change.id);
  return list.map((b) => (b.id === change.id ? { ...b, ...change.set } : b));
}

/**
 * The same for the Library showing only Favorites: a bookmark whose star is
 * still being saved isn't in the server's list yet, but belongs in it.
 */
export function applyInFavorites(
  list: LibraryBookmark[],
  change: BookmarkChange,
): LibraryBookmark[] {
  if ("many" in change) return change.many.reduce((now, one) => applyInFavorites(now, one), list);
  const starred = "set" in change && change.set.favorite ? change.row : undefined;
  return applyBookmarkChange(
    starred ? applyBookmarkChange(list, { put: starred, at: 0 }) : list,
    change,
  );
}

/**
 * What a change made in one list means for another that shows the bookmark
 * too: a star shows there as well, and what was archived or trashed is gone
 * there. It comes back with Undo, but `put` itself only knows the place in
 * the list it was made in.
 */
export function inAnotherList(
  change: BookmarkChange,
  later: BookmarkChange[],
): BookmarkChange | null {
  if ("many" in change) {
    const many = change.many.flatMap((one) => inAnotherList(one, later) ?? []);
    return many.length ? { many } : null;
  }
  if ("put" in change) return null;
  if (!("hide" in change)) return change;
  const back = (c: BookmarkChange): boolean =>
    "many" in c ? c.many.some(back) : "put" in c && c.put.id === change.id;
  return later.some(back) ? null : change;
}
