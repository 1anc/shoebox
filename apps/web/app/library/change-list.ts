import "server-only";
import type { About } from "@/lib/changes/once";
import { approveSuggestions, decideIcon, skipSuggestions, undoApprovals } from "../review/actions";
import { saveNew } from "./actions";
import { restoreBookmark, setArchived, setFavorite, trashBookmark } from "./bookmark-actions";
import {
  addToCategories,
  archiveMany,
  favoriteMany,
  restoreMany,
  tagMany,
  takeOutOfCategories,
  trashMany,
  untagMany,
} from "./bulk-actions";
import {
  createCategory,
  moveCategory,
  pinCategory,
  renameCategory,
  restoreCategory,
  setBookmarkCategories,
  setCategoryIcon,
  trashCategory,
} from "./category-actions";
import { rememberCategorySort } from "./filter-actions";
import { addToBookmark, setNote } from "./save-sheet-actions";
import {
  addTag,
  deleteTag,
  mergeTags,
  removeTag,
  renameTag,
  restoreTag,
  unmergeTags,
} from "./tag-actions";
import { deleteBookmarkForever, deleteCategoryForever, emptyTrash } from "./trash-actions";

/** A change: what it does, and what it is about. */
function change<F extends (...args: never[]) => Promise<unknown>>(
  run: F,
  field: string,
  subjects: (...args: Parameters<F>) => string[],
) {
  return {
    run,
    about: (...args: Parameters<F>): About => ({ field, subjects: subjects(...args) }),
  };
}
const first = (id: string) => [id];
const all = (ids: string[]) => ids;

/**
 * Every change the web app can send (Issue #168). `/api/changes` runs
 * only what is in this list, so each one is made at most once. Two changes are
 * about the same thing when their field and one of their subjects match: then
 * the older one is never made after the newer one.
 */
export const changes = {
  setFavorite: change(setFavorite, "favorite", first),
  favoriteMany: change(favoriteMany, "favorite", all),
  setArchived: change(setArchived, "archived", first),
  archiveMany: change(archiveMany, "archived", all),
  trashBookmark: change(trashBookmark, "trash", first),
  restoreBookmark: change(restoreBookmark, "trash", first),
  trashMany: change(trashMany, "trash", all),
  restoreMany: change(restoreMany, "trash", all),
  deleteBookmarkForever: change(deleteBookmarkForever, "trash", first),
  emptyTrash: change(emptyTrash, "trash", () => []),
  // These only add, or keep both texts, so a newer change never makes them unwanted.
  setNote: change(setNote, "note", () => []),
  addToBookmark: change(addToBookmark, "note", () => []),
  saveNew: change(saveNew, "save", () => []),

  setBookmarkCategories: change(setBookmarkCategories, "categories", first),
  addToCategories: change(addToCategories, "categories", all),
  takeOutOfCategories: change(takeOutOfCategories, "categories", (added) => [
    ...new Set(added.map((l) => l.bookmark_id)),
  ]),

  addTag: change(addTag, "tags", first),
  removeTag: change(removeTag, "tags", first),
  restoreTag: change(restoreTag, "tags", first),
  tagMany: change(tagMany, "tags", all),
  untagMany: change(untagMany, "tags", all),
  renameTag: change(renameTag, "tag name", first),
  mergeTags: change(mergeTags, "tag", first),
  unmergeTags: change(unmergeTags, "tag", first),
  deleteTag: change(deleteTag, "tag", first),

  createCategory: change(createCategory, "category", (_name, _parent, id) => (id ? [id] : [])),
  trashCategory: change(trashCategory, "category", first),
  restoreCategory: change(restoreCategory, "category", first),
  deleteCategoryForever: change(deleteCategoryForever, "category", first),
  renameCategory: change(renameCategory, "category name", first),
  moveCategory: change(moveCategory, "category place", first),
  pinCategory: change(pinCategory, "category pin", first),
  setCategoryIcon: change(setCategoryIcon, "category icon", first),
  rememberCategorySort: change(rememberCategorySort, "category sort", first),

  approveSuggestions: change(approveSuggestions, "suggestion", all),
  skipSuggestions: change(skipSuggestions, "suggestion", all),
  undoApprovals: change(undoApprovals, "suggestion", all),
  decideIcon: change(decideIcon, "category icon", (_id, categoryId) => [categoryId]),
};

export type Changes = typeof changes;
export type ChangeName = keyof Changes;
export type ChangeArgs<N extends ChangeName> = Parameters<Changes[N]["run"]>;
export type ChangeAnswer<N extends ChangeName> = Awaited<ReturnType<Changes[N]["run"]>>;
