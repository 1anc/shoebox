"use client";

import { useCallback, useSyncExternalStore } from "react";

const KEY = "shoebox.panel-open";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

/**
 * Whether the bookmark panel on the right is open. The app remembers it
 * between visits (spec 1b): closed stays closed until a bookmark is clicked.
 */
export function usePanelOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => true,
  );
  const setOpen = useCallback((next: boolean) => {
    try {
      localStorage.setItem(KEY, next ? "1" : "0");
    } catch {
      // Private browsing can refuse storage; the panel still works this visit.
    }
    listeners.forEach((cb) => cb());
  }, []);
  return [open, setOpen];
}
