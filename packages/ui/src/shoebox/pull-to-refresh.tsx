"use client";

import { ArrowDown, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Icon } from "../icon";
import { cn } from "../lib/utils";
import { atTop, pullDistance, pullReady, PULL_TRIGGER } from "./pull-gesture";

/** Places where a downward swipe means something else. */
const NOT_HERE = 'input, textarea, select, [contenteditable="true"], [role="dialog"]';

/**
 * Pull to refresh (spec 1b): on a touch screen, pulling down at the top of
 * a screen shows a small circle that follows the finger; letting go past the
 * mark calls `onRefresh`, and the circle spins while `refreshing` is true.
 * It takes over from the browser's own pull to refresh, so the app behaves
 * the same in the Android app and in a phone browser.
 */
export function PullToRefresh({
  onRefresh,
  refreshing,
}: {
  onRefresh: () => void;
  refreshing: boolean;
}) {
  const [distance, setDistance] = useState(0);
  const start = useRef<number | null>(null);
  const latest = useRef({ onRefresh, distance });
  latest.current = { onRefresh, distance };

  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overscrollBehaviorY;
    root.style.overscrollBehaviorY = "contain";

    const down = (e: TouchEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const ok =
        e.touches.length === 1 && !target?.closest(NOT_HERE) && atTop(target, window.scrollY);
      start.current = ok ? e.touches[0]!.clientY : null;
    };
    const move = (e: TouchEvent) => {
      if (start.current === null) return;
      const d = pullDistance(e.touches[0]!.clientY - start.current);
      setDistance(d);
      // Once pulling, the page mustn't also scroll or bounce.
      if (d > 0 && e.cancelable) e.preventDefault();
    };
    const up = () => {
      if (start.current === null) return;
      start.current = null;
      if (pullReady(latest.current.distance)) latest.current.onRefresh();
      setDistance(0);
    };
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", up);
    document.addEventListener("touchcancel", up);
    return () => {
      root.style.overscrollBehaviorY = before;
      document.removeEventListener("touchstart", down);
      document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", up);
      document.removeEventListener("touchcancel", up);
    };
  }, []);

  const shown = refreshing ? PULL_TRIGGER : distance;
  if (shown === 0) return null;
  const ready = pullReady(distance);
  return (
    <div
      role={refreshing ? "status" : undefined}
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 flex justify-center"
      style={{ transform: `translateY(${shown - PULL_TRIGGER / 2}px)` }}
    >
      <div
        className={cn(
          "flex size-control items-center justify-center rounded-full border border-line bg-background text-ink-2 shadow-xs",
          !refreshing && "transition-transform",
        )}
      >
        {refreshing ? (
          <Icon icon={LoaderCircle} label="Refreshing" className="motion-safe:animate-spin" />
        ) : (
          <Icon icon={ArrowDown} className={cn("transition-transform", ready && "rotate-180")} />
        )}
      </div>
    </div>
  );
}
