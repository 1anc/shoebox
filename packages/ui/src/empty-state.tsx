import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Icon } from "./icon";
import { illustrations, type IllustrationName } from "./illustrations";

type EmptyStateProps = {
  title: string;
  text?: string;
  /** One of the five drawings. Other empty states use a 40px icon instead. */
  drawing?: IllustrationName;
  icon?: LucideIcon;
  action?: ReactNode;
};

/** The message shown when a list or screen has nothing in it. */
export function EmptyState({ title, text, drawing, icon, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center gap-space-2 px-space-6 py-space-12 text-center text-ink-2">
      {drawing ? (
        <div className="mb-space-1 w-(--ill-w) text-(--ill-line)">{illustrations[drawing]}</div>
      ) : icon ? (
        <Icon icon={icon} size="xl" className="text-ink-3" />
      ) : null}
      <div className="type-heading text-ink">{title}</div>
      {text ? <div className="type-small">{text}</div> : null}
      {action}
    </div>
  );
}
