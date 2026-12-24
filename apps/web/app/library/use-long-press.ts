"use client";

import { useRef } from "react";

/** How long a finger stays down before it counts as a long-press. */
const HOLD_MS = 500;
/** A finger that moves this far is scrolling, not holding. */
const SLOP_PX = 10;

/**
 * Long-press with a finger (the owner, 2026-12-19: on a bookmark it selects).
 * Returns handlers for the row's wrapper, and `swallow`, which says whether
 * the click that follows a long-press should be ignored. The handlers also
 * stop the right-click menu from opening for a finger, since a long-press
 * means select there; a mouse's right-click still opens it.
 */
export function useLongPress(onLongPress: (id: string) => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const touch = useRef(false);

  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    start.current = null;
  };

  const handlers = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      touch.current = e.pointerType === "touch";
      if (!touch.current) return;
      // Keeps the menu's own long-press from opening it.
      e.preventDefault();
      fired.current = false;
      start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        fired.current = true;
        cancel();
        onLongPress(id);
      }, HOLD_MS);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > SLOP_PX) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onContextMenu: (e: React.MouseEvent) => {
      // The phone's own long-press menu: a finger selects instead.
      if (touch.current) e.preventDefault();
    },
  });

  /** True once for the click that ends a long-press. */
  const swallow = () => {
    const was = fired.current;
    fired.current = false;
    return was;
  };

  return { handlers, swallow };
}
