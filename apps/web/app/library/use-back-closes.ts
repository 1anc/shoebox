"use client";

import { useEffect, useRef } from "react";
import { useWide } from "./use-wide";

declare global {
  interface Window {
    /**
     * Asked by the Android app when the phone's Back is pressed
     * (MainActivity.java). True: the page handled it.
     */
    shoeboxBack?: () => boolean;
  }
}

/** Marks the history step that an open bookmark adds. */
const MARK = "shoeboxBookmark";

function ours(): boolean {
  const state: unknown = window.history.state;
  return typeof state === "object" && state !== null && MARK in state;
}

/**
 * On a phone an open bookmark covers the list, so it is a screen of its own:
 * the phone's Back closes it (Issue #64). Opening it adds a step to the
 * browser's history, Back takes that step off and closes the bookmark, and
 * × takes it off too. On a wide screen the bookmark sits beside the list, so
 * Back keeps its usual meaning.
 */
export function useBackCloses(open: boolean, close: () => void) {
  const wide = useWide();
  const covering = open && !wide;
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    if (!covering) {
      window.shoeboxBack = () => false;
      return;
    }
    // Keep the state Next.js keeps there, so going back needs no reload.
    window.history.pushState({ ...(window.history.state as object), [MARK]: true }, "");
    const onBack = () => {
      if (!ours()) closeRef.current();
    };
    window.addEventListener("popstate", onBack);
    window.shoeboxBack = () => {
      window.history.back();
      return true;
    };
    return () => {
      window.removeEventListener("popstate", onBack);
      window.shoeboxBack = () => false;
      // Closed some other way (×, a tab tap): take the bookmark's step off.
      if (ours()) window.history.back();
    };
  }, [covering]);
}
