"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** How often the list is reloaded while details are being fetched, and for how long. */
export const REFRESH_EVERY_MS = 3_000;
export const REFRESH_FOR_MS = 90_000;

/**
 * While any bookmark still says "Getting details", reloads the list every few
 * seconds so the title appears without a manual refresh (spec 2.3). Stops
 * after 90 seconds; slower retries show up on the next visit.
 */
export function useRefreshWhileProcessing(processingIds: string[]): void {
  // A new save restarts the 90 seconds.
  const key = processingIds.join(",");
  const router = useRouter();
  useEffect(() => {
    if (!key) return;
    const started = Date.now();
    const timer = setInterval(() => {
      if (Date.now() - started > REFRESH_FOR_MS) clearInterval(timer);
      else router.refresh();
    }, REFRESH_EVERY_MS);
    return () => clearInterval(timer);
  }, [key, router]);
}
