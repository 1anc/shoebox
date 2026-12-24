import { X, type LucideIcon } from "lucide-react";
import type { ComponentProps } from "react";
import { Icon } from "../icon";
import { cn } from "../lib/utils";

type ChipProps = Omit<ComponentProps<"button">, "children"> & {
  label: string;
  /** What the category is inside, "Food". It gives way first when there is no room. */
  inside?: string;
  icon?: LucideIcon;
  count?: number;
  selected?: boolean;
  /**
   * default: categories and choices (32px).
   * quiet: the library's filter row (28px, grey, no border). On turns dark.
   * new: a new category the AI suggests (dashed, AI colour).
   */
  variant?: "default" | "quiet" | "new";
  /** A filter that is on: shows a × after the label, and pressing removes it. */
  removable?: boolean;
};

/** A small pressable pill: a category, a filter or a choice. Press to turn on or off. */
export function Chip({
  label,
  inside,
  icon,
  count,
  selected = false,
  variant = "default",
  removable = false,
  className,
  ...rest
}: ChipProps) {
  const quiet = variant === "quiet";
  return (
    <button
      type="button"
      aria-pressed={selected}
      data-variant={variant}
      className={cn(
        // A 44px invisible touch area around the smaller visible chip.
        "relative inline-flex max-w-full shrink-0 items-center gap-space-1 rounded-md border whitespace-nowrap transition-[background-color,border-color,transform] duration-(--dur-fast) after:absolute after:-inset-x-0.5 active:scale-96",
        "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        quiet
          ? "type-small h-chip-sm px-space-2 font-medium after:inset-y-[calc((var(--chip-h-sm)-var(--row-min))/2)]"
          : "type-control h-chip px-space-3 after:inset-y-[calc((var(--chip-h)-var(--row-min))/2)]",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : quiet
            ? "border-transparent bg-surface-2 text-ink-2"
            : variant === "new"
              ? "border-dashed border-ai bg-surface text-ai"
              : "border-line bg-background text-ink shadow-xs",
        selected && variant === "new" && "border-solid border-ai bg-ai-soft text-ai",
        className,
      )}
      {...rest}
    >
      {icon ? <Icon icon={icon} size={quiet ? "sm" : "md"} /> : null}
      {inside ? (
        <span className="flex min-w-0 whitespace-pre">
          <span className="min-w-0 truncate">{inside}</span>
          <span className="shrink-0"> › </span>
          <span className="max-w-full shrink-0 truncate">{label}</span>
        </span>
      ) : (
        <span className="min-w-0 truncate">{label}</span>
      )}
      {count !== undefined ? (
        <span className={cn("numbers-tabular font-normal", selected ? "opacity-80" : "text-ink-3")}>
          {count}
        </span>
      ) : null}
      {removable ? <Icon icon={X} size={quiet ? "sm" : "md"} /> : null}
    </button>
  );
}
