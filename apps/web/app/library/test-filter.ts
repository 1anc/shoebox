import type { ContentType, Filters, Sort } from "@shoebox/core/search/filters";
import type { FilterCounts } from "./filter-counts";
import type { LibraryBookmark } from "./types";

/**
 * Filters and counts for the made-up test library (test-library.ts), so the
 * browser tests can try the Filters panel without a database. Only a rough
 * copy of the database's filter_bookmarks and filter_counts: the real ones
 * are checked in supabase/tests/filters.sql and on the preview.
 */

const typeOf = (b: LibraryBookmark): ContentType => (b.type === "link" ? "other" : b.type);

type Skip = keyof Filters | "";

function passes(
  b: LibraryBookmark,
  f: Filters,
  subtree: (id: string) => Set<string>,
  skip: Skip = "",
): boolean {
  if (skip !== "archived" && !!b.archived !== f.archived) return false;
  if (skip !== "types" && f.types.length && !f.types.includes(typeOf(b))) return false;
  if (skip !== "sites" && f.sites.length) {
    if (!f.sites.some((s) => s.toLowerCase() === b.site.toLowerCase())) return false;
  }
  if (skip !== "categories" && f.categories.length) {
    const inside = new Set(f.categories.flatMap((id) => [...subtree(id)]));
    if (!b.categories.some((c) => c.id && inside.has(c.id))) return false;
  }
  if (skip !== "tags" && f.tags.length && !b.tags.some((t) => f.tags.includes(t.id))) return false;
  if (skip !== "favorite" && f.favorite && !b.favorite) return false;
  if (skip !== "notes" && f.notes && !b.note) return false;
  if (skip !== "needs" && f.needs) return false;
  if (skip !== "date" && f.date && /^\d{4}$/.test(f.date)) {
    if (!b.savedAt.startsWith(f.date)) return false;
  }
  return true;
}

export function sampleFilter(
  list: LibraryBookmark[],
  f: Filters,
  subtree: (id: string) => Set<string>,
): LibraryBookmark[] {
  return list.filter((b) => passes(b, f, subtree));
}

export function sampleSort(list: LibraryBookmark[], sort: Sort): LibraryBookmark[] {
  if (sort === "oldest") return [...list].reverse();
  // The made-up bookmarks have never been opened: newest saved first. Best
  // match keeps the list as it is (the test search has no ranking).
  if (sort === "opened" || sort === "best") return list;
  if (sort === "title") return [...list].sort((a, b) => a.title.localeCompare(b.title));
  return list;
}

export function sampleCounts(
  list: LibraryBookmark[],
  f: Filters,
  subtree: (id: string) => Set<string>,
  categoryIds: string[],
): FilterCounts {
  const count = (skip: Skip, test: (b: LibraryBookmark) => boolean) =>
    list.filter((b) => passes(b, f, subtree, skip) && test(b)).length;
  const types: Record<string, number> = {};
  const tags: Record<string, number> = {};
  const sites: Record<string, number> = {};
  for (const b of list) {
    if (passes(b, f, subtree, "types")) types[typeOf(b)] = (types[typeOf(b)] ?? 0) + 1;
    if (passes(b, f, subtree, "sites") && b.site) sites[b.site] = (sites[b.site] ?? 0) + 1;
    if (passes(b, f, subtree, "tags")) for (const t of b.tags) tags[t.id] = (tags[t.id] ?? 0) + 1;
  }
  return {
    total: count("", () => true),
    types,
    sites: Object.entries(sites).map(([site, n]) => ({ site, n })),
    categories: Object.fromEntries(
      categoryIds.map((id) => {
        const inside = subtree(id);
        return [id, count("categories", (b) => b.categories.some((c) => c.id && inside.has(c.id)))];
      }),
    ),
    tags,
    date: { today: 0, week: 0, month: 0, year: count("date", () => true) },
    favorites: count("favorite", (b) => !!b.favorite),
    notes: count("notes", (b) => !!b.note),
    needs: 0,
    archived: count("archived", (b) => !!b.archived),
  };
}
