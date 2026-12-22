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
    const state = { ...(window.history.state as object) } as Record<string, unknown>;
    if (MARK in state) {
      // A reload with the bookmark open (Issue #86): the browser kept the
      // mark on this step. Take it off, so Back to this step closes the bookmark.
      delete state[MARK];
      window.history.replaceState(state, "");
    }
    // Keep the state Next.js keeps there, so going back needs no reload.
    window.history.pushState({ ...state, [MARK]: true }, "");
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

/**
 * Closes the open bookmark, then runs `then` once its history step is off.
 * Closing takes that step off with Back, which would undo a navigation
 * started at the same moment, so `then` waits for it.
 */
export function closeThen(close: () => void, then: () => void) {
  if (!ours()) {
    close();
    then();
    return;
  }
  window.addEventListener("popstate", () => setTimeout(then, 0), { once: true });
  close();
}
