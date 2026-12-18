import { Folder, type LucideIcon } from "lucide-react";
import { Icon } from "../icon";
import { cn } from "../lib/utils";

type CategoryLabelProps = {
  name: string;
  /** A Lucide icon (Lucide only, no emoji: the owner, 2026-12-15). Folder when not set. */
  icon?: LucideIcon;
  className?: string;
};

/** A category's icon and name, as shown on a bookmark row (12px, thin line). */
export function CategoryLabel({ name, icon = Folder, className }: CategoryLabelProps) {
  return (
    <span
      className={cn(
        "type-label inline-flex items-center gap-space-1 whitespace-nowrap text-ink-2",
        className,
      )}
    >
      <Icon icon={icon} size="xs" thin />
      {name}
    </span>
  );
}
