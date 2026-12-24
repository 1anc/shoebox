import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

/**
 * The part of a screen that is waiting for new results: the list, never the
 * top of the screen. While `loading`, it fades (after a short pause, so a
 * quick answer doesn't flash) and tells screen readers it's busy. The title,
 * search, filters and sort above it stay at full strength and keep working,
 * so the owner can pick several filters in a row (design decision
 * 2026-12-21). Use this for every list that reloads; never fade a whole page.
 */
export function LoadingArea({
  loading,
  className,
  ...props
}: ComponentProps<"div"> & { loading: boolean }) {
  return (
    <div
      aria-busy={loading || undefined}
      className={cn("transition-opacity", loading && "opacity-50 delay-100", className)}
      {...props}
    />
  );
}
