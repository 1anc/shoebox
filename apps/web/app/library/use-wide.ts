"use client";

import { useSyncExternalStore } from "react";

/** The width where the sidebar shows and the bookmark sits beside the list (Tailwind lg). */
export const WIDE = "(min-width: 64rem)";

/** Whether the screen is wide (desktop layout) right now. */
export function useWide(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}
