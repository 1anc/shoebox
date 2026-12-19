import { Check, Sparkles, X, type LucideIcon } from "lucide-react";
import { Icon } from "../icon";
import { cn } from "../lib/utils";

/**
 * An AI suggestion with ✓ and ✗ (design-decisions.md, Review): an existing
 * category with its icon, or a "+ new" category, dashed in the AI colour.
 * Once decided it shows as approved (accent) or skipped (struck through),
 * and the buttons go away. Used in Review, and later in the Inbox (spec 2.4).
 */
export function SuggestionChip({
  label,
  icon,
  isNew = false,
  state = "pending",
  title,
  onApprove,
  onSkip,
  disabled,
}: {
  label: string;
  /** The category's icon; "+ new" suggestions always show the sparkles. */
  icon?: LucideIcon;
  isNew?: boolean;
  state?: "pending" | "approved" | "skipped";
  /** The full path, shown on hover. */
  title?: string;
  onApprove: () => void;
  onSkip: () => void;
  disabled?: boolean;
}) {
  const text = isNew ? `+ new: ${label}` : label;
  return (
    <span
      data-state={state}
      title={title}
      className={cn(
        "type-label inline-flex h-chip-sm items-center rounded-md border bg-surface",
        isNew ? "border-dashed border-ai" : "border-line-strong",
        state === "approved" && "border-solid border-primary bg-accent",
        state === "skipped" && "border-line line-through",
      )}
    >
      <span
        className={cn(
          "inline-flex items-center gap-space-1 pl-space-2",
          state === "pending" ? "pr-space-1" : "pr-space-2",
          isNew ? "text-ai" : "text-ink",
          state === "approved" && "text-accent-foreground",
          state === "skipped" && "text-ink-3",
        )}
      >
        <Icon icon={isNew ? Sparkles : (icon ?? Sparkles)} size="xs" />
        {text}
      </span>
      {state === "pending" ? (
        <>
          <ChipButton
            icon={Check}
            label={`Approve ${text}`}
            onClick={onApprove}
            disabled={disabled}
            ok
          />
          <ChipButton icon={X} label={`Skip ${text}`} onClick={onSkip} disabled={disabled} />
        </>
      ) : null}
    </span>
  );
}

function ChipButton({
  icon,
  label,
  onClick,
  disabled,
  ok = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  ok?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        // A taller invisible touch area around the slim button.
        "relative grid h-full w-chip-sm place-items-center border-l border-line after:absolute after:inset-x-0 after:-inset-y-space-2 hover:bg-surface-sunken disabled:opacity-50",
        "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        ok ? "text-success" : "text-ink-3",
      )}
    >
      <Icon icon={icon} size="sm" />
    </button>
  );
}
