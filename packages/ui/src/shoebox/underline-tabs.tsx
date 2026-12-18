"use client";

import { Tabs as TabsPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "../lib/utils";

/**
 * Shoebox's tab bar (the bookmark page's Page / Reader / Details, Settings).
 * A grey line runs under all the tabs, and the selected tab's dark underline
 * sits directly on that line (design-decisions.md, 2026-12-13).
 */
export const UnderlineTabs = TabsPrimitive.Root;
export const UnderlineTabsContent = TabsPrimitive.Content;

export function UnderlineTabsList({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        "flex gap-space-1 overflow-x-auto shadow-[inset_0_calc(-1*var(--border-w))_0_var(--line)] [scrollbar-width:none]",
        className,
      )}
      {...props}
    />
  );
}

export function UnderlineTabsTrigger({
  className,
  ...props
}: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "type-control h-control flex-none border-b-2 border-transparent px-space-3 font-semibold text-ink-3 transition-colors hover:text-ink",
        "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        "data-[state=active]:border-primary data-[state=active]:text-ink",
        className,
      )}
      {...props}
    />
  );
}
