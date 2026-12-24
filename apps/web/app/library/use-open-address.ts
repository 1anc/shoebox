"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { isTakingOff } from "./use-back-closes";

/** The tabs of the bookmark page (spec 6.1), as the address names them. */
export const VIEWS = ["page", "reader", "copy", "details"] as const;
export type View = (typeof VIEWS)[number];

/** The bookmark and tab the address asks for when the page loads (Issue #86). */
export function useOpenFromAddress(): { id: string | null; view: View } {
  const params = useSearchParams();
  const pathname = usePathname();
  // While the server's page starts up, the browser must say what the server said.
  const startingUp = useSyncExternalStore(
    noChanges,
    () => false,
    () => true,
  );
  // A list that comes back without a new page (after the Categories page showed
  // early): the browser's address has the bookmark, the router's doesn't.
  if (!startingUp && window.location.pathname === pathname)
    return openFromAddress(new URLSearchParams(window.location.search));
  return openFromAddress(params);
}

const noChanges = () => () => {};

/** The bookmark and tab an address names. */
export function openFromAddress(params: Pick<URLSearchParams, "get">): {
  id: string | null;
  view: View;
} {
  const view = params.get("view");
  return {
    id: params.get("open") || null,
    view: (VIEWS as readonly string[]).includes(view ?? "") ? (view as View) : "page",
  };
}

/** The address with the open bookmark and tab in it, or without them when `id` is null. */
export function openAddress(href: string, id: string | null, view: View): string {
  const url = new URL(href);
  url.searchParams.delete("open");
  url.searchParams.delete("view");
  if (id) {
    url.searchParams.set("open", id);
    // Page is where a bookmark opens anyway, so it stays out of the address.
    if (view !== "page") url.searchParams.set("view", view);
  }
  return url.pathname + url.search + url.hash;
}

/**
 * True when a screen that is just starting up shows a bookmark the address no
 * longer names: Back was pressed after a reload, before the page's code had
 * loaded. The screen then follows the address, not the other way round.
 */
export function missedBack(id: string | null): boolean {
  if (!id) return false;
  return openFromAddress(new URLSearchParams(window.location.search)).id !== id;
}

/**
 * The bookmark and tab on screen, and the path of the list they are in.
 * Undefined while no list screen says so. The path matters: on Back to another
 * list, the browser is already there while this list is still on screen.
 */
let showing: { path: string; id: string | null; view: View } | undefined;

type Write = (data: unknown, unused: string, url?: string | URL | null) => void;
let ownReplace: Write = () => {};
let ownPush: Write = () => {};

/** Rewrites the step we are on as it is, for our own writes (the bookmark is not put back). */
export function rewriteStep(state: unknown, address: string) {
  ownReplace(state, "", address);
}

/** Adds a step, for our own writes. */
export function addStepHere(state: unknown, address: string) {
  ownPush(state, "", address);
}

/**
 * The Next.js router doesn't notice a bookmark opening or closing, so each
 * time it writes the address of this same list, the bookmark in it is out of date. A
 * server action that refreshes the page even added a history step for it, and
 * Back then did nothing (Issue #148). So its writes for this list get the
 * bookmark put back, and a step to where we already are is never added.
 *
 * Telling the router instead was tried: that cancels whatever it is doing, so
 * a list still loading was lost and a quick Undo blinked.
 */
function keepBookmarkInAddress() {
  const push: Write = window.history.pushState.bind(window.history);
  const replace: Write = window.history.replaceState.bind(window.history);
  ownReplace = replace;
  ownPush = push;
  const fixed = (data: unknown, url?: string | URL | null) => {
    const byNext = typeof data === "object" && data !== null && "__NA" in data;
    if (!byNext || !url || showing?.path !== window.location.pathname) return null;
    const to = new URL(url, window.location.href);
    if (to.origin !== window.location.origin || to.pathname !== window.location.pathname)
      return null;
    return openAddress(to.href, showing.id, showing.view);
  };
  window.history.pushState = (data, unused, url) => {
    const to = fixed(data, url);
    if (to !== null && to === hereAddress()) replace(data, unused, to);
    else push(data, unused, to ?? url);
  };
  window.history.replaceState = (data, unused, url) =>
    replace(data, unused, fixed(data, url) ?? url);
}

function hereAddress(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

if (typeof window !== "undefined") keepBookmarkInAddress();

/**
 * Keeps the open bookmark and its tab in the page address (spec 6.1, Issue
 * #86), so a reload or a copied link shows the same bookmark on the same tab.
 * It rewrites the current history step instead of adding one (the bookmark's
 * own step is added by use-back-closes.ts, and this runs after it), without
 * the Next.js router noticing: the list doesn't need to load again for this.
 */
export function useOpenAddress(id: string | null, view: View, turn: number) {
  const address = useSearchParams().toString();
  const pathname = usePathname();
  const started = useRef(false);
  useEffect(() => {
    const starting = !started.current;
    started.current = true;
    if (starting && missedBack(id)) return;
    showing = { path: pathname, id, view };
    // Back or Forward is leaving for another list: its address isn't ours.
    if (pathname !== window.location.pathname) return;
    // The step being left keeps its bookmark, so Forward can open it again.
    // `turn` changes once it is off.
    if (isTakingOff()) return;
    const next = openAddress(window.location.href, id, view);
    if (next !== hereAddress()) rewriteStep(window.history.state, next);
  }, [id, view, address, pathname, turn]);
  useEffect(
    () => () => {
      showing = undefined;
    },
    [],
  );
}
