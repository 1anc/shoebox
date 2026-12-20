"use client";

import { useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** The tabs of the bookmark page (spec 6.1), as the address names them. */
export const VIEWS = ["page", "reader", "copy", "details"] as const;
export type View = (typeof VIEWS)[number];

/** The bookmark and tab the address asks for when the page loads (Issue #86). */
export function useOpenFromAddress(): { id: string | null; view: View } {
  const params = useSearchParams();
  const view = params.get("view");
  return {
    id: params.get("open") || null,
    view: (VIEWS as readonly string[]).includes(view ?? "") ? (view as View) : "page",
  };
}

/** The address with the open bookmark and tab in it, or without them when `id` is null. */
export function openAddress(href: string, id: string | null, view: View): string {
  const url = new URL(href);
  url.searchParams.delete("open");
  url.searchParams.delete("view");
  if (id) {
    url.searchParams.set("open", id);
    // Page is where a bookmark opens anyway, so it stays out of the address.
    if (view !== "page") url.searchParams.set("view", view);
  }
  return url.pathname + url.search + url.hash;
}

/**
 * Keeps the open bookmark and its tab in the page address (spec 6.1, Issue
 * #86), so a reload or a copied link shows the same bookmark on the same tab.
 * It rewrites the current history step instead of adding one, so the
 * browser's Back is unchanged (on the phone, use-back-closes.ts adds the
 * bookmark's own step, and this runs after it). It goes around the Next.js
 * router on purpose: the list doesn't need to load again for this. When
 * something else changes the address (a search, a filter, the sort), the
 * bookmark is put back into it.
 */
export function useOpenAddress(id: string | null, view: View) {
  const address = useSearchParams().toString();
  useEffect(() => {
    const next = openAddress(window.location.href, id, view);
    const now = window.location.pathname + window.location.search + window.location.hash;
    if (next !== now) window.history.replaceState(window.history.state, "", next);
  }, [id, view, address]);
}
