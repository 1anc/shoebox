"use client";

import { useCallback, useSyncExternalStore } from "react";

/** The sidebar and the Categories page remember their open branches separately (spec 4.1). */
export type BranchesFor = "sidebar" | "categories-page";
const KEYS: Record<BranchesFor, string> = {
  sidebar: "shoebox.sidebar-open",
  "categories-page": "shoebox.categories-page-open",
};
const listeners = new Set<() => void>();

/** The stored list as text, so the snapshot stays the same between reads. */
function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? "[]";
  } catch {
    return "[]";
  }
}

function store(key: string, ids: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // Private browsing can refuse storage; the tree still works this visit.
  }
  listeners.forEach((cb) => cb());
}

/**
 * Which category branches are open in the sidebar. The app remembers them
 * between visits (spec 4.1), separately for the sidebar and the Categories page.
 */
export function useOpenBranches(
  where: BranchesFor = "sidebar",
): [Set<string>, (id: string) => void, () => void] {
  const key = KEYS[where];
  const stored = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => read(key),
    () => "[]",
  );
  let open: Set<string>;
  try {
    open = new Set(JSON.parse(stored) as string[]);
  } catch {
    open = new Set();
  }
  const toggle = useCallback(
    (id: string) => {
      const next = new Set(JSON.parse(read(key)) as string[]);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      store(key, [...next]);
    },
    [key],
  );
  const collapseAll = useCallback(() => store(key, []), [key]);
  return [open, toggle, collapseAll];
}
