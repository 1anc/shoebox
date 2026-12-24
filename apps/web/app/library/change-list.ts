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
  trashMany,
  undoAddToCategories,
  undoTagMany,
  type AddedLink,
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

/**
 * A change: what it does, and what it is about. `without`: the same change
 * leaving out some of its subjects, for one that can be about several.
 */
function change<F extends (...args: never[]) => Promise<unknown>>(
  run: F,
  field: string,
  subjects: (...args: Parameters<F>) => string[],
  without?: (skip: Set<string>, ...args: Parameters<F>) => [...Parameters<F>],
) {
  return {
    run,
    without,
    about: (...args: Parameters<F>): About => ({ field, subjects: subjects(...args) }),
  };
}
/** What a suggestion is about: its bookmark, and its category unless that is new. */
type SuggestedLink = { bookmark_id: string; category_id: string | null };
const withLinks = <Answer>(
  run: (ids: string[]) => Promise<Answer>,
): ((ids: string[], links: SuggestedLink[]) => Promise<Answer>) => run;
const first = (id: string) => [id];
const all = (ids: string[]) => ids;
const others = <Rest extends unknown[]>(
  skip: Set<string>,
  ids: string[],
  ...rest: Rest
): [string[], ...Rest] => [ids.filter((id) => !skip.has(id)), ...rest];

// A bookmark's category, or its tag by name: another category or tag of the
// same bookmark is another thing.
const link = (bookmarkId: string, other: string) => `${bookmarkId} ${other.trim().toLowerCase()}`;
const linksBetween = (ids: string[], categoryIds: string[]) =>
  ids.flatMap((id) => categoryIds.map((c) => link(id, c)));
const skippedLinks = (skip: Set<string>, ids: string[], categoryIds: string[]): AddedLink[] =>
  ids.flatMap((id) =>
    categoryIds
      .filter((c) => skip.has(link(id, c)))
      .map((c) => ({ bookmark_id: id, category_id: c })),
  );
const tagged = (ids: string[], name: string) => ids.map((id) => link(id, name));
const notTagged = (skip: Set<string>, ids: string[], name: string) =>
  ids.filter((id) => !skip.has(link(id, name)));

/**
 * Every change the web app can send (Issue #168). `/api/changes` runs
 * only what is in this list, so each one is made at most once. Two changes are
 * about the same thing when their field and one of their subjects match: then
 * the older one is never made after the newer one.
 */
export const changes = {
  setFavorite: change(setFavorite, "favorite", first),
  favoriteMany: change(favoriteMany, "favorite", all, others),
  setArchived: change(setArchived, "archived", first),
  archiveMany: change(archiveMany, "archived", all, others),
  trashBookmark: change(trashBookmark, "trash", first),
  restoreBookmark: change(restoreBookmark, "trash", first),
  trashMany: change(trashMany, "trash", all, others),
  restoreMany: change(restoreMany, "trash", all, others),
  deleteBookmarkForever: change(deleteBookmarkForever, "trash", first),
  emptyTrash: change(emptyTrash, "trash", () => []),
  // These only add, or keep both texts, so a newer change never makes them unwanted.
  setNote: change(setNote, "note", () => []),
  addToBookmark: change(addToBookmark, "note", () => []),
  saveNew: change(saveNew, "save", () => []),

  setBookmarkCategories: change(
    setBookmarkCategories,
    "categories",
    (id, now, before) =>
      [...now.filter((c) => !before.includes(c)), ...before.filter((c) => !now.includes(c))].map(
        (c) => link(id, c),
      ),
    (skip, id, now, before) => {
      const keep = (c: string) => !skip.has(link(id, c));
      return [id, now.filter(keep), before.filter(keep)];
    },
  ),
  addToCategories: change(addToCategories, "categories", linksBetween, (skip, ids, categoryIds) => [
    ids,
    categoryIds,
    skippedLinks(skip, ids, categoryIds),
  ]),
  undoAddToCategories: change(
    undoAddToCategories,
    "categories",
    linksBetween,
    (skip, ids, categoryIds, changeId) => [
      ids,
      categoryIds,
      changeId,
      skippedLinks(skip, ids, categoryIds),
    ],
  ),

  addTag: change(addTag, "tags", (id, name) => [link(id, name)]),
  removeTag: change(removeTag, "tags", (id, tag) => [link(id, tag.name)]),
  restoreTag: change(restoreTag, "tags", (id, tag) => [link(id, tag.name)]),
  tagMany: change(tagMany, "tags", tagged, (skip, ids, name) => [notTagged(skip, ids, name), name]),
  undoTagMany: change(undoTagMany, "tags", tagged, (skip, ids, name, changeId) => [
    notTagged(skip, ids, name),
    name,
    changeId,
  ]),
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

  // The links are only for the app, which keeps changes to one bookmark in order.
  approveSuggestions: change(withLinks(approveSuggestions), "suggestion", all, others),
  skipSuggestions: change(skipSuggestions, "suggestion", all, (skip, ids, on) => [
    others(skip, ids)[0],
    on,
  ]),
  undoApprovals: change(withLinks(undoApprovals), "suggestion", all, others),
  decideIcon: change(decideIcon, "category icon", (_id, categoryId) => [categoryId]),
};

export type Changes = typeof changes;
export type ChangeName = keyof Changes;
export type ChangeArgs<N extends ChangeName> = Parameters<Changes[N]["run"]>;
export type ChangeAnswer<N extends ChangeName> = Awaited<ReturnType<Changes[N]["run"]>>;
