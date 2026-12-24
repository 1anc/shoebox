import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { readFilters, readSort, safeTimeZone, type Sort } from "@shoebox/core/search/filters";
import { serverNow } from "@/lib/changes/server-now";
import { AppShell } from "./app-shell";
import { sortCookieName, TIME_ZONE_COOKIE } from "./filter-counts";
import { loadCategoryInfo, loadLibrary, type Place } from "./load";

/** A page address's query, as Next.js hands it over. */
export type PageParams = Record<string, string | string[] | undefined>;

/** The titles of places that aren't categories. */
const NAMES = { inbox: "Inbox" } as const;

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
  const info = place.kind === "category" ? await loadCategoryInfo(place.id) : null;
  if (place.kind === "category" && info === null) notFound();
  const remembered: Sort | null =
    place.kind === "category"
      ? (info?.sort ?? null)
      : (readSort({ sort: jar.get(sortCookieName(place.kind))?.value }) ?? null);
  const asked = readSort(params);
  // A search starts on Best match; the owner can pick another sort for it (spec 5.3).
  const sort: Sort = query.trim()
    ? (asked ?? "best")
    : ((asked !== "best" ? asked : null) ??
      (remembered !== "best" ? remembered : null) ??
      "newest");
  const shuffle = typeof params.shuffle === "string" ? params.shuffle.slice(0, 16) : "";
  const loadedAt = serverNow();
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
      loadedAt={loadedAt}
      place={
        place.kind === "category"
          ? { id: place.id, name: info?.name ?? "" }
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
