import { Folder, FolderPlus, X, type LucideIcon } from "lucide-react";
import { Icon } from "../icon";
import { cn } from "../lib/utils";

type CategoryChipProps = {
  /** The category's name, or its path ("Food › Baking"). */
  label: string;
  /** A Lucide icon (Lucide only, no emoji). Folder when not set. */
  icon?: LucideIcon;
  /**
   * An AI suggestion (design-decisions 040, the save sheet): dashed in the AI
   * colour. "new" is a category that doesn't exist yet and shows a folder
   * with a plus, made when the owner adds it.
   */
  suggestion?: "existing" | "new";
  /** Where a new category would go ("Food › Baking"), said on pointing and to screen readers. */
  inside?: string;
  /** "md" sits in a row of 32px chips (the picker); "xs" is the save sheet's quiet row. */
  size?: "xs" | "md";
  /** Adds a suggestion. Pressing the chip itself does this. */
  onAdd?: () => void;
  /** Removes the category, or skips the suggestion (the small ×). */
  onRemove: () => void;
  disabled?: boolean;
};

/**
 * A bookmark's category as a small quiet chip with a ×, or an AI suggestion
 * the owner adds by pressing it. 24px to look at; both the chip and its ×
 * have taller invisible touch areas.
 */
export function CategoryChip({
  label,
  icon,
  suggestion,
  inside,
  size = "xs",
  onAdd,
  onRemove,
  disabled,
}: CategoryChipProps) {
  const shown = suggestion === "new" ? FolderPlus : (icon ?? Folder);
  const words =
    suggestion === "new" ? `new category ${label}${inside ? ` in ${inside}` : ""}` : label;
  const glyph = size === "md" ? "md" : "xs";
  const body = (
    <>
      <Icon icon={shown} size={glyph} />
      <span className="min-w-0 truncate">{label}</span>
    </>
  );
  return (
    <span
      data-suggestion={suggestion}
      title={label}
      className={cn(
        "inline-flex max-w-full shrink-0 items-center rounded-md border whitespace-nowrap",
        size === "md" ? "type-control h-chip" : "type-label h-chip-xs",
        suggestion ? "border-dashed border-ai text-ai" : "border-line bg-background text-ink",
      )}
    >
      {suggestion ? (
        <button
          type="button"
          title={inside ? `New category in ${inside} · tap to add` : "Suggested · tap to add"}
          aria-label={`Add ${words} (suggested)`}
          onClick={onAdd}
          disabled={disabled}
          className={touch(
            cn(
              "flex h-full min-w-0 items-center gap-space-1 rounded-l-md",
              size === "md" ? "pl-space-3" : "pl-space-2",
            ),
          )}
        >
          {body}
        </button>
      ) : (
        <span className="flex min-w-0 items-center gap-space-1 pl-space-2">{body}</span>
      )}
      <button
        type="button"
        aria-label={suggestion ? `Skip ${words}` : `Remove ${label}`}
        title={suggestion ? "Skip" : "Remove"}
        onClick={onRemove}
        disabled={disabled}
        className={touch(
          cn(
            "mx-space-1 grid shrink-0 place-items-center rounded-full opacity-70 hover:bg-surface-sunken hover:opacity-100",
            // Two buttons in one chip: the × reaches a little further out than it looks.
            size === "md" ? "size-chip-xs after:-inset-x-space-2" : "size-space-4",
          ),
        )}
      >
        <Icon icon={X} size="xs" />
      </button>
    </span>
  );
}

/** A taller invisible touch area around a slim button (spec: 48 dp to touch). */
function touch(className: string) {
  return cn(
    "relative after:absolute after:inset-x-0 after:-inset-y-space-3 disabled:opacity-50",
    "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
    className,
  );
}

/** The "+ Choose" chip at the end of a row of category chips: opens the picker. */
export function CategoryAddChip({
  label,
  icon,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={touch(
        "type-label inline-flex h-chip-xs shrink-0 items-center gap-space-1 rounded-md border border-line bg-background px-space-3 whitespace-nowrap text-ink hover:bg-surface-sunken",
      )}
    >
      <Icon icon={icon} size="xs" />
      {label}
    </button>
  );
}
