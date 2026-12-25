"use client";

import { useCallback, useSyncExternalStore } from "react";

const values = new Map<string, unknown>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/**
 * Like React's `useState`, but it stays when the owner goes to another screen
 * and comes back, until the page is loaded again. For what was decided on a
 * screen whose data may not have it yet (Issue #168). `first` must be the same
 * value each time, so not made on the spot.
 */
export function useStays<T>(name: string, first: T) {
  const read = () => (values.has(name) ? (values.get(name) as T) : first);
  const value = useSyncExternalStore(subscribe, read, () => first);
  const set = useCallback(
    (next: (now: T) => T) => {
      values.set(name, next(values.has(name) ? (values.get(name) as T) : first));
      for (const listener of listeners) listener();
    },
    [name, first],
  );
  return [value, set] as const;
}
