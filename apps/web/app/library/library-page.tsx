import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { readFilters, readSort, safeTimeZone, type Sort } from "@shoebox/core/search/filters";
import { AppShell } from "./app-shell";
import { sortCookieName, TIME_ZONE_COOKIE } from "./filter-counts";
import { loadCategoryInfo, loadLibrary, loadTagName, type Place } from "./load";

/** A page address's query, as Next.js hands it over. */
export type PageParams = Record<string, string | string[] | undefined>;

/** The titles of places that aren't categories. */
const NAMES = { inbox: "Inbox", favorites: "Favorites", archive: "Archive" } as const;

/**
 * The list for the Library, the Inbox or a category (spec 1b, 2.4, 4.1),
 * inside the frame that keeps the sidebar on screen. An open category is a
 * place: its name is the page title, with Back. Filters and the sort come
 * from the address (spec 5.2, 5.3); without a sort there, the one the place
 * remembers is used.
 */
export async function LibraryPage({
  place,
  query,
  params = {},
}: {
  place: Place;
  query: string;
  params?: PageParams;
}) {
  const jar = await cookies();
  const filters = readFilters(params);
  const [info, tagName] = await Promise.all([
    place.kind === "category" ? loadCategoryInfo(place.id) : null,
    place.kind === "tag" ? loadTagName(place.id) : null,
  ]);
  if (place.kind === "category" && info === null) notFound();
  if (place.kind === "tag" && tagName === null) notFound();
  // A tag's list has no remembered sort of its own (newest first).
  const remembered: Sort | null =
    place.kind === "category"
      ? (info?.sort ?? null)
      : place.kind === "tag"
        ? null
        : (readSort({ sort: jar.get(sortCookieName(place.kind))?.value }) ?? null);
  const asked = readSort(params);
  // A search starts on Best match; the owner can pick another sort for it (spec 5.3).
  const sort: Sort = query.trim()
    ? (asked ?? "best")
    : ((asked !== "best" ? asked : null) ??
      (remembered !== "best" ? remembered : null) ??
      "newest");
  const shuffle = typeof params.shuffle === "string" ? params.shuffle.slice(0, 16) : "";
  const bookmarks = await loadLibrary(query, place, {
    filters,
    sort,
    // Without a shuffle in the address, Random changes once a day.
    seed: shuffle || new Date().toISOString().slice(0, 10),
    timeZone: safeTimeZone(jar.get(TIME_ZONE_COOKIE)?.value),
  });
  return (
    <AppShell
      bookmarks={bookmarks}
      place={
        place.kind === "category"
          ? { id: place.id, name: info?.name ?? "" }
          : place.kind === "tag"
            ? { id: place.id, name: `#${tagName ?? ""}`, tag: true }
            : place.kind === "library"
              ? null
              : { id: place.kind, name: NAMES[place.kind] }
      }
      query={query}
      filters={filters}
      sort={sort}
    />
  );
}
