"use server";

import { cookies } from "next/headers";
import {
  readFilters,
  safeTimeZone,
  sorts,
  toDatabaseFilters,
  type Sort,
} from "@shoebox/core/search/filters";
import { createSupabase } from "@/lib/supabase/server";
import { emptyCounts, TIME_ZONE_COOKIE, toFilterCounts, type FilterCounts } from "./filter-counts";
import {
  filterPlace,
  loadCategories,
  placeFilters,
  testPlace,
  testSubtree,
  type Place,
} from "./load";
import { sampleCounts } from "./test-filter";

/**
 * The counts for the Filters panel (FILT-2): for each option, how many
 * bookmarks choosing it would show. `params` is the page address's query.
 */
export async function loadFilterCounts(
  place: Place,
  params: string,
): Promise<FilterCounts | { error: string }> {
  const search = new URLSearchParams(params);
  const filters = readFilters(search);
  const query = (search.get("q") ?? "").trim();
  const supabase = await createSupabase();
  if (!supabase) {
    if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return emptyCounts();
    const { categories } = await loadCategories();
    let list = await testPlace(place);
    if (query) list = list.filter((b) => b.title.toLowerCase().includes(query.toLowerCase()));
    return sampleCounts(
      list,
      placeFilters(place, filters),
      testSubtree,
      categories.map((c) => c.id),
    );
  }
  const tz = safeTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value);
  const { data, error } = await supabase.rpc("filter_counts", {
    filters: toDatabaseFilters(filters, filterPlace(place), tz),
    query,
  });
  if (error) return { error: "Couldn't count the filters. Check your connection and try again." };
  return toFilterCounts(data);
}

/**
 * Remembers the sort the owner chose for a category (spec 5.3), in the database.
 * The Library, the Inbox, Favorites and Archive keep theirs in a cookie on
 * this device, which the browser sets itself (app-shell.tsx).
 */
export async function rememberCategorySort(id: string, sort: Sort): Promise<{ ok: boolean }> {
  if (!sorts.some((s) => s.value === sort)) return { ok: false };
  const supabase = await createSupabase();
  if (!supabase) return { ok: process.env.SHOEBOX_TEST_LIBRARY === "1" };
  const { error } = await supabase
    .from("categories")
    .update({ sort_order: sort === "newest" ? "" : sort })
    .eq("id", id);
  return { ok: !error };
}
