"use client";

import { useCallback, useSyncExternalStore } from "react";

const KEY = "shoebox.recent-categories";
const MAX = 3;
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

/**
 * The categories the owner added bookmarks to lately on this device, newest first:
 * listed first in Select many's Add to category picker (spec 4.5).
 */
export function useRecentCategories(): [string[], (id: string) => void] {
  const stored = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "[]",
  );
  let recent: string[];
  try {
    recent = JSON.parse(stored) as string[];
  } catch {
    recent = [];
  }
  const remember = useCallback((id: string) => {
    if (!id) return;
    const next = [id, ...(JSON.parse(read()) as string[]).filter((n) => n !== id)].slice(0, MAX);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private browsing can refuse storage; nothing is listed first.
    }
    listeners.forEach((cb) => cb());
  }, []);
  return [recent, remember];
}
