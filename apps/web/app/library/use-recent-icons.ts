"use client";

import { useCallback, useSyncExternalStore } from "react";

const KEY = "shoebox.recent-icons";
const MAX = 12;
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

/** The icons picked lately on this device, newest first, for the picker's Recent row (spec 4.2). */
export function useRecentIcons(): [string[], (name: string) => void] {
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
  const remember = useCallback((name: string) => {
    if (!name) return;
    const next = [name, ...(JSON.parse(read()) as string[]).filter((n) => n !== name)].slice(
      0,
      MAX,
    );
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private browsing can refuse storage; Recent just stays empty.
    }
    listeners.forEach((cb) => cb());
  }, []);
  return [recent, remember];
}
