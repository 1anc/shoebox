"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { filterParams, type Filters, type Sort } from "@shoebox/core/search/filters";

/**
 * The list's search words, filters and sort, which live in the page address
 * (spec 5.2, 5.3). `go` changes them: the chips change at once, and the list
 * follows when the server answers (`pending` until then, FILT-1). Every
 * change starts from what is on screen, not from the address, which may not
 * have caught up with the last change yet.
 */
export function useListAddress(server: { filters: Filters; sort: Sort; q: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(server);

  function go(next: { filters?: Filters; sort?: Sort; shuffle?: boolean; q?: string }) {
    const filters = next.filters ?? shown.filters;
    const q = next.q ?? shown.q;
    // Starting or ending a search drops the sort: a new search starts on Best
    // match, and the place's own sort comes back after it (spec 5.3).
    const searchChanged = next.q !== undefined && !!q.trim() !== !!shown.q.trim();
    const sort: Sort = next.sort ?? (searchChanged ? (q.trim() ? "best" : "newest") : shown.sort);
    const p = filterParams(filters, {
      q,
      // The sort goes into the address only once the owner picks one, so the place's
      // remembered sort (or Best match, while searching) applies otherwise.
      sort:
        next.sort && next.sort !== "best"
          ? next.sort
          : next.sort || searchChanged || !params.get("sort")
            ? null
            : sort,
      shuffle: next.shuffle
        ? Math.random().toString(36).slice(2, 10)
        : (params.get("shuffle") ?? undefined),
    });
    start(() => {
      setShown({ filters, sort, q });
      const query = p.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    });
  }

  return { filters: shown.filters, sort: shown.sort, q: shown.q, go, pending };
}
