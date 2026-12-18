"use client";

import { useCallback, useSyncExternalStore } from "react";

export type ReaderSize = "s" | "m" | "l";

const KEY = "shoebox.reader-size";
const listeners = new Set<() => void>();

function read(): ReaderSize {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === "s" || saved === "l" ? saved : "m";
  } catch {
    return "m";
  }
}

/** The Reader tab's Aa choice, kept on this device like a browser's reader mode. */
export function useReaderSize(): [ReaderSize, (size: ReaderSize) => void] {
  const size = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    read,
    () => "m" as const,
  );
  const setSize = useCallback((next: ReaderSize) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Private browsing can refuse storage; the size still applies this visit.
    }
    listeners.forEach((cb) => cb());
  }, []);
  return [size, setSize];
}
