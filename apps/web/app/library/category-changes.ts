import type { LibraryCategory } from "./types";

/**
 * A change to the categories on screen that the owner just made, shown
 * before the server confirms it (architecture pattern 14).
 * - `set`: new values for one category, such as `{ pinned: true }` or a new name.
 * - `hide`: categories that leave the sidebar (Move to Trash takes a whole branch).
 * - `put`: categories that come back (Undo, Restore), unless already there.
 */
export type CategoryChange =
  | { id: string; set: Partial<Omit<LibraryCategory, "id">> }
  | { hide: string[] }
  | { put: LibraryCategory[] };

export function applyCategoryChange(
  list: LibraryCategory[],
  change: CategoryChange,
): LibraryCategory[] {
  if ("put" in change) {
    const have = new Set(list.map((c) => c.id));
    return [...list, ...change.put.filter((c) => !have.has(c.id))];
  }
  if ("hide" in change) {
    const gone = new Set(change.hide);
    return list.filter((c) => !gone.has(c.id));
  }
  return list.map((c) => (c.id === change.id ? { ...c, ...change.set } : c));
}
