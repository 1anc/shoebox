"use client";

import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

/**
 * The event the Android app sends to the page when the owner comes back to the app
 * or a save from the share sheet has uploaded (spec 2.1).
 */
export const REFRESH_EVENT = "shoebox:refresh";

/**
 * Keeps the list up to date with saves made elsewhere (the phone's share
 * sheet, the extension, another device): reloads it when the page comes back
 * into view and when the Android app says a save arrived. Also gives pull to
 * refresh its reload, with `refreshing` true until the new list is on screen.
 */
export function useRefreshOnReturn(): { refresh: () => void; refreshing: boolean } {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const refresh = () => startRefresh(() => router.refresh());

  useEffect(() => {
    const reload = () => router.refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") reload();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(REFRESH_EVENT, reload);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(REFRESH_EVENT, reload);
    };
  }, [router]);

  return { refresh, refreshing };
}
