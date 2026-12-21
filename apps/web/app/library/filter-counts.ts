import type { DatePreset } from "@shoebox/core/search/filters";

/** How many bookmarks each filter option would show (FILT-2). */
export type FilterCounts = {
  /** Bookmarks shown with every filter that is on. */
  total: number;
  /** By content type, as the database names them ("other" = links). */
  types: Record<string, number>;
  /** The biggest sites and subreddits, biggest first. */
  sites: { site: string; n: number }[];
  /** By category id, its subcategories included. */
  categories: Record<string, number>;
  /** By tag id. */
  tags: Record<string, number>;
  date: Record<DatePreset, number>;
  favorites: number;
  notes: number;
  needs: number;
  archived: number;
};

/** Cookie with the time zone the browser is in (set by the frame). */
export const TIME_ZONE_COOKIE = "shoebox-tz";

/** Cookie with the sort the Library or the Inbox remembers on this device. */
export function sortCookieName(place: "library" | "inbox"): string {
  return `shoebox-sort-${place}`;
}

export function emptyCounts(): FilterCounts {
  return {
    total: 0,
    types: {},
    sites: [],
    categories: {},
    tags: {},
    date: { today: 0, week: 0, month: 0, year: 0 },
    favorites: 0,
    notes: 0,
    needs: 0,
    archived: 0,
  };
}

/** Turns the rows of the database's filter_counts into FilterCounts. */
export function toFilterCounts(
  rows: { facet: string; value: string; bookmarks: number }[],
): FilterCounts {
  const out = emptyCounts();
  for (const r of rows) {
    if (r.facet === "total") out.total = r.bookmarks;
    else if (r.facet === "types") out.types[r.value] = r.bookmarks;
    else if (r.facet === "sites") out.sites.push({ site: r.value, n: r.bookmarks });
    else if (r.facet === "categories") out.categories[r.value] = r.bookmarks;
    else if (r.facet === "tags") out.tags[r.value] = r.bookmarks;
    else if (r.facet === "date") out.date[r.value as DatePreset] = r.bookmarks;
    else if (r.facet === "favorites") out.favorites = r.bookmarks;
    else if (r.facet === "notes") out.notes = r.bookmarks;
    else if (r.facet === "needs") out.needs = r.bookmarks;
    else if (r.facet === "archived") out.archived = r.bookmarks;
  }
  out.sites.sort((a, b) => b.n - a.n || a.site.localeCompare(b.site));
  return out;
}
