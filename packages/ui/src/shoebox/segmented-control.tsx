"use client";

import type { LucideIcon } from "lucide-react";
import { ToggleGroup as ToggleGroupPrimitive } from "radix-ui";
import { Icon } from "../icon";
import { cn } from "../lib/utils";

type Option<T extends string> = { value: T; label: string; icon?: LucideIcon };

type SegmentedControlProps<T extends string> = {
  options: Option<T>[];
  value: T;
  onValueChange: (value: T) => void;
  /** What the control chooses, for screen readers ("Time range"). */
  label: string;
  className?: string;
};

/**
 * Pick one of a few options (Insights range, Text size, sort).
 * Each segment is as wide as its label, with the same padding on both sides
 * (flex widths, design-decisions.md 2026-12-13). One option is always chosen.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  label,
  className,
}: SegmentedControlProps<T>) {
  return (
    <ToggleGroupPrimitive.Root
      type="single"
      value={value}
      onValueChange={(next) => {
        if (next) onValueChange(next as T);
      }}
      aria-label={label}
      className={cn("flex w-fit max-w-full gap-0.5 rounded-md bg-surface-2 p-0.75", className)}
    >
      {options.map((o) => (
        <ToggleGroupPrimitive.Item
          key={o.value}
          value={o.value}
          className={cn(
            "type-control relative inline-flex h-control-sm items-center justify-center gap-space-1 rounded-sm px-space-3 whitespace-nowrap text-ink-2 after:absolute after:inset-x-0 after:inset-y-[calc((var(--control-sm)-var(--row-min))/2)]",
            "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
            "data-[state=on]:bg-background data-[state=on]:text-ink data-[state=on]:shadow-sm",
          )}
        >
          {o.icon ? <Icon icon={o.icon} /> : null}
          {o.label}
        </ToggleGroupPrimitive.Item>
      ))}
    </ToggleGroupPrimitive.Root>
  );
}
