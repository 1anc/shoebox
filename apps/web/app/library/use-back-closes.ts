"use client";

import { useEffect, useRef, useState } from "react";
import { missedBack, openAddress, rewriteStep } from "./use-open-address";

declare global {
  interface Window {
    /**
     * Asked by the Android app when the phone's Back is pressed
     * (MainActivity.java). True: the page handled it.
     */
    shoeboxBack?: () => boolean;
  }
}

/**
 * How this works (docs/decisions/, 2026-12-24, "Back and the browser's history"):
 *
 * - Opening a bookmark adds one step to the browser's history: "the
 *   bookmark's step". It is recognised by the browser's own name for it (the
 *   Navigation API's `key`), which survives Next.js rewriting the address and
 *   a reload.
 * - Going back off that step never reaches Next.js. The step underneath still
 *   has the address from before the bookmark was opened, so Next.js would
 *   fetch and show that older list. Instead that step is given the address and
 *   the page that are on screen now, without the bookmark.
 */

const STORE = "shoebox.bookmark-steps";

/** The browser's names for the steps that opened bookmarks added, in this tab. */
function readSteps(): string[] {
  try {
    const kept: unknown = JSON.parse(sessionStorage.getItem(STORE) ?? "[]");
    return Array.isArray(kept) ? kept.filter((k): k is string => typeof k === "string") : [];
  } catch {
    return [];
  }
}

function addStep(key: string) {
  // Only steps that are still in the history, so the list stays short.
  const live = new Set(window.navigation.entries().map((e) => e.key));
  try {
    const steps = readSteps().filter((k) => live.has(k) && k !== key);
    sessionStorage.setItem(STORE, JSON.stringify([...steps, key]));
  } catch {
    // Without storage a reload adds a second step, so Back needs one more press.
  }
  added.add(key);
}

/** The same, for this page load: storage can be refused (private browsing). */
const added = new Set<string>();

function isStep(key: string | undefined): boolean {
  return key !== undefined && (added.has(key) || readSteps().includes(key));
}

/** Old browsers have no Navigation API: Back there leaves the page, as it does on any site. */
const supported = () => typeof window !== "undefined" && "navigation" in window;

/** Whether the browser is on an open bookmark's step. */
export function onBookmarkStep(): boolean {
  return supported() && isStep(window.navigation.currentEntry?.key);
}

/** The step the browser is leaving, noted just before Back or Forward moves. */
type Left = { key: string; index: number; state: unknown; href: string };
let left: Left | null = null;

/** True from taking the bookmark's step off until the browser has done it. */
let takingOff = false;
export const isTakingOff = () => takingOff;
/** Runs once the bookmark's step is off (closeThen). */
let afterwards: (() => void) | null = null;

/** The list screen on show, if any. */
type Screen = {
  /** Back was pressed on the open bookmark. */
  close: () => void;
  /** Back or Forward went somewhere else on this same screen. */
  moved: () => void;
  /** The bookmark's step has been taken off. */
  settled: () => void;
};
let screen: Screen | null = null;

if (supported()) {
  window.navigation.addEventListener("navigate", (e) => {
    const from = window.navigation.currentEntry;
    if (e.navigationType !== "traverse" || !from) return;
    left = {
      key: from.key,
      index: from.index,
      state: window.history.state,
      href: window.location.href,
    };
  });
  window.addEventListener(
    "popstate",
    (e) => {
      const from = left;
      left = null;
      const now = window.navigation.currentEntry;
      const oneBack = from !== null && now?.index === from.index - 1;
      if (!oneBack || !isStep(from.key) || !(screen || takingOff)) {
        takingOff = false;
        afterwards = null;
        screen?.moved();
        return;
      }
      // Before Next.js hears of it (it listens too, but not in the capture phase).
      e.stopImmediatePropagation();
      rewriteStep(from.state, openAddress(from.href, null, "page"));
      if (!takingOff) {
        screen?.close();
        return;
      }
      takingOff = false;
      const then = afterwards;
      afterwards = null;
      screen?.settled();
      then?.();
    },
    { capture: true },
  );
}

/**
 * Closes the bookmark when its list is out of sight, because the page a phone
 * tab asked for is showing early (frame.tsx). A list on show does it itself.
 */
export function closeOutOfSight() {
  if (!screen && onBookmarkStep()) window.history.back();
}

function takeOff() {
  takingOff = true;
  window.history.back();
}

/**
 * Back closes an open bookmark, on a phone (Issue #64) and on a wide screen
 * too (the owner, 2026-12-23: Back used to leave the Library). × and anything
 * else that closes or hides the bookmark takes its step off as well. Opening
 * another bookmark while one is open adds no new step, and filters and search
 * never add one, so Back never walks through them.
 *
 * `moved` is called when Back or Forward lands on this same screen by itself,
 * so the bookmark on screen can follow the address. Answers a number that
 * changes when the bookmark's step has just been taken off or put on, for
 * useOpenAddress to look at the address again.
 */
export function useBackCloses(id: string | null, close: () => void, moved: () => void): number {
  const open = id !== null;
  const [turn, setTurn] = useState(0);
  const started = useRef(false);
  const calls = useRef({ close, moved });
  useEffect(() => {
    calls.current = { close, moved };
  });

  useEffect(() => {
    const path = window.location.pathname;
    const mine: Screen = {
      close: () => calls.current.close(),
      moved: () => {
        // On the way to another list, the address isn't about this one.
        if (window.location.pathname === path) calls.current.moved();
      },
      settled: () => setTurn((n) => n + 1),
    };
    screen = mine;
    return () => {
      // Leaving for another page keeps the step: Back from there comes back
      // to the bookmark, and one more Back closes it.
      if (screen === mine) screen = null;
    };
  }, []);

  useEffect(() => {
    window.shoeboxBack = () => {
      if (!open) return false;
      if (onBookmarkStep()) window.history.back();
      else calls.current.close();
      return true;
    };
    return () => {
      window.shoeboxBack = () => false;
    };
  }, [open]);

  useEffect(() => {
    const starting = !started.current;
    started.current = true;
    if (starting && missedBack(id)) {
      calls.current.moved();
      return;
    }
    // While a step is being taken off, `settled` runs this again.
    if (!supported() || takingOff) return;
    const on = onBookmarkStep();
    if (!open) {
      if (on) takeOff();
      return;
    }
    if (on) return;
    // The step underneath is the list alone, also when the page was opened
    // from a link to a bookmark.
    const { state } = window.history;
    rewriteStep(state, openAddress(window.location.href, null, "page"));
    window.history.pushState(state, "");
    const key = window.navigation.currentEntry?.key;
    if (key) addStep(key);
    // Only opening and closing matter here, not which bookmark is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, turn]);

  return turn;
}

/**
 * Closes the open bookmark, then runs `then` once its history step is off.
 * Taking that step off goes back one, which would undo a navigation started
 * at the same moment, so `then` waits for it.
 */
export function closeThen(close: () => void, then: () => void) {
  if (onBookmarkStep()) afterwards = then;
  close();
  if (!afterwards) then();
}
