import { Sparkles, X } from "lucide-react";
import { Icon } from "../icon";
import { cn } from "../lib/utils";

type TagProps = {
  name: string;
  /** Added by AI: a small grey ✨ replaces the # (the only AI hint). */
  ai?: boolean;
  /** Shows a × inside the pill. A tag the person removes is never re-added. */
  onRemove?: () => void;
  className?: string;
};

/** A tag pill: "#sourdough", or "✨ recipe" when the AI added it. */
export function Tag({ name, ai = false, onRemove, className }: TagProps) {
  return (
    <span
      className={cn(
        "type-label inline-flex h-space-6 items-center gap-0.5 rounded-full bg-surface-2 pl-space-2 text-ink-2",
        onRemove ? "pr-0" : "pr-space-2",
        className,
      )}
    >
      {ai ? (
        <Icon icon={Sparkles} size="xs" className="text-ink-3" label="Added by AI" />
      ) : (
        <span className="text-ink-3" aria-hidden="true">
          #
        </span>
      )}
      {name}
      {onRemove ? (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remove tag ${name}`}
          className="relative inline-grid h-full place-items-center rounded-full pr-space-2 pl-0.5 after:absolute after:-inset-x-1 after:-inset-y-2.5 hover:text-ink focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          <Icon icon={X} size="xs" />
        </button>
      ) : null}
    </span>
  );
}
