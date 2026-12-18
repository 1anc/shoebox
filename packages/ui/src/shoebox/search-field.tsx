"use client";

import { LoaderCircle, Search, X } from "lucide-react";
import { useId, type ComponentProps } from "react";
import { Icon } from "../icon";
import { cn } from "../lib/utils";

type SearchFieldProps = Omit<ComponentProps<"input">, "type" | "onChange" | "value"> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Visible hint for the keyboard shortcut ("/"), shown while the field is empty. */
  shortcut?: string;
  /** Name for screen readers. Defaults to "Search". */
  label?: string;
  /** True while results are on their way: the magnifier becomes a spinner. */
  busy?: boolean;
};

/**
 * The search box. Outlined with a light shadow so it never blends into the
 * page (design-decisions.md). A × clears it; while empty it shows the shortcut.
 * While `busy`, a spinner replaces the magnifier until the results arrive.
 */
export function SearchField({
  value,
  onValueChange,
  shortcut,
  label = "Search",
  busy = false,
  className,
  ...rest
}: SearchFieldProps) {
  const id = useId();
  return (
    <div
      className={cn(
        "flex h-control items-center gap-space-2 rounded-md border border-input bg-field pr-space-1 pl-space-3 shadow-xs transition-colors",
        "focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
        className,
      )}
    >
      {busy ? (
        <Icon
          icon={LoaderCircle}
          label="Searching"
          className="text-ink-3 motion-safe:animate-spin"
        />
      ) : (
        <Icon icon={Search} className="text-ink-3" />
      )}
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        value={value}
        aria-busy={busy || undefined}
        onChange={(e) => onValueChange(e.target.value)}
        className="type-body min-w-0 flex-1 bg-transparent outline-none placeholder:text-ink-3"
        {...rest}
      />
      {value ? (
        <button
          type="button"
          onClick={() => onValueChange("")}
          aria-label="Clear search"
          className="relative inline-grid size-control-sm place-items-center rounded-sm text-ink-3 after:absolute after:-inset-2 hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Icon icon={X} />
        </button>
      ) : shortcut ? (
        <kbd className="type-meta mr-space-1 rounded-sm border border-input px-1.5 font-mono text-ink-3">
          {shortcut}
        </kbd>
      ) : null}
    </div>
  );
}
