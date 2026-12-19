"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Swiping left or right changes the bookmark page's tab on a phone (spec
 * 6.1). The tabs sit side by side in a row that scrolls sideways and snaps
 * to one tab, so a swipe follows the thumb. A swipe that starts inside the
 * Page tab's frame still moves the row: the browser passes a sideways swipe
 * the framed site doesn't use on to the row. On a wide screen the row
 * doesn't scroll by hand; tapping a tab still moves it.
 *
 * Only the open tab and its neighbours, plus tabs already seen, are drawn, so
 * opening a bookmark doesn't load every tab at once.
 */
export function useSwipePanes<T extends string>(
  order: readonly T[],
  tab: T,
  setTab: (t: T) => void,
) {
  // The row, kept in state so the effects below run once it is on screen.
  const [row, ref] = useState<HTMLDivElement | null>(null);
  const current = useRef(tab);
  const change = useRef(setTab);
  useEffect(() => {
    current.current = tab;
    change.current = setTab;
  });

  const [seen, setSeen] = useState<ReadonlySet<T>>(() => new Set([tab]));
  if (!seen.has(tab)) setSeen(new Set(seen).add(tab));

  // A tab tapped (or restored): move the row to it.
  const first = useRef(true);
  useEffect(() => {
    if (!row) return;
    const left = order.indexOf(tab) * row.clientWidth;
    if (Math.abs(row.scrollLeft - left) < 2) return;
    const still = first.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    row.scrollTo({ left, behavior: still ? "instant" : "smooth" });
    first.current = false;
  }, [row, order, tab]);
  useEffect(() => {
    first.current = false;
  }, []);

  // A swipe came to rest: open the tab it rests on.
  useEffect(() => {
    if (!row) return;
    const rested = () => {
      const t = order[Math.round(row.scrollLeft / Math.max(row.clientWidth, 1))];
      if (t && t !== current.current) change.current(t);
    };
    // The width changes when a foldable phone opens: stay on the same tab.
    const resized = new ResizeObserver(() => {
      row.scrollTo({ left: order.indexOf(current.current) * row.clientWidth, behavior: "instant" });
    });
    row.addEventListener("scrollend", rested);
    resized.observe(row);
    return () => {
      row.removeEventListener("scrollend", rested);
      resized.disconnect();
    };
  }, [row, order]);

  const near = useCallback(
    (t: T) => seen.has(t) || Math.abs(order.indexOf(t) - order.indexOf(tab)) <= 1,
    [order, seen, tab],
  );
  return { setRow: ref, near };
}
