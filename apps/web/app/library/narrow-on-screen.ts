import type { ContentType, Filters } from "@shoebox/core/search/filters";
import type { LibraryBookmark } from "./types";

const typeOf = (b: LibraryBookmark): ContentType => (b.type === "link" ? "other" : b.type);

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** `to` keeps every choice of `from` and may only narrow it (empty means "any"). */
const narrower = (from: string[], to: string[]) =>
  from.length === 0 || to.every((x) => from.includes(x));

/**
 * The list the moment a filter is switched on, before the server's answer
 * arrives (spec 5.2: a choice applies to the list at once; product rule 6).
 * When the new filters only narrow what the server last sent (Favorites, Has
 * notes, Needs details, a content type or a site), the bookmarks already on
 * screen that don't pass are hidden at once. Anything else (a category, a
 * date, Archived, or taking a filter off) needs bookmarks the screen doesn't
 * have, so the list stays as it is until the server answers. This is only a
 * stand-in: the server's list replaces it as soon as it arrives (Issue #126).
 */
export function narrowOnScreen(
  bookmarks: LibraryBookmark[],
  from: Filters,
  to: Filters,
): LibraryBookmark[] {
  const onlyNarrows =
    same(from.categories, to.categories) &&
    from.date === to.date &&
    from.archived === to.archived &&
    (to.favorite || !from.favorite) &&
    (to.notes || !from.notes) &&
    (to.needs || !from.needs) &&
    narrower(from.types, to.types) &&
    narrower(
      from.sites.map((s) => s.toLowerCase()),
      to.sites.map((s) => s.toLowerCase()),
    );
  if (!onlyNarrows) return bookmarks;
  // Only what changed: the server already applied the filters it was sent.
  const favorite = to.favorite && !from.favorite;
  const notes = to.notes && !from.notes;
  const needs = to.needs && !from.needs;
  const types = same(from.types, to.types) ? [] : to.types;
  const sites = same(from.sites, to.sites) ? [] : to.sites.map((s) => s.toLowerCase());
  if (!favorite && !notes && !needs && !types.length && !sites.length) return bookmarks;
  return bookmarks.filter(
    (b) =>
      (!favorite || !!b.favorite) &&
      (!notes || !!b.note?.trim()) &&
      (!needs || !!b.needsDetails) &&
      (!types.length || types.includes(typeOf(b))) &&
      (!sites.length || sites.includes(b.site.toLowerCase())),
  );
}
