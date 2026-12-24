import { Check, CircleAlert, Inbox, Star } from "lucide-react";
import { Icon } from "@shoebox/ui/icon";
import { CategoryLabel } from "@shoebox/ui/shoebox/category-label";
import { typeIcon } from "@shoebox/ui/shoebox/type-icon";
import { cn } from "@shoebox/ui/lib/utils";
import { categoryIcon } from "./category-icon";
import { MatchSnippet } from "./match-snippet";
import { timeAgo } from "./time-ago";
import type { LibraryBookmark } from "./types";

/** The site's favicon. Until favicons are fetched (#8), a letter square stands in. */
export function SiteMark({ bookmark }: { bookmark: LibraryBookmark }) {
  if (bookmark.type === "note") return <Icon icon={typeIcon.note} size="sm" />;
  return (
    <span
      aria-hidden="true"
      className="inline-grid size-icon-sm place-items-center rounded-xs border bg-surface-2 leading-none font-semibold text-ink-2 [font-size:calc(var(--icon-sm)*0.64)]"
    >
      {bookmark.site
        .replace(/^(www\.|r\/)/, "")
        .charAt(0)
        .toUpperCase()}
    </span>
  );
}

type BookmarkRowProps = {
  bookmark: LibraryBookmark;
  active: boolean;
  /** A plain click opens the bookmark, or selects it while selecting (spec 4.5). */
  onOpen: (e: React.MouseEvent) => void;
  /** Set while selecting many: whether this one is selected. */
  selected?: boolean;
};

/** One bookmark in the library list (prototype: .bm). */
export function BookmarkRow({ bookmark: b, active, onOpen, selected }: BookmarkRowProps) {
  const selecting = selected !== undefined;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active && !selecting ? "true" : undefined}
      aria-pressed={selecting ? selected : undefined}
      className={cn(
        "flex w-full items-start gap-space-3 px-gutter py-space-3 text-left transition-colors hover:bg-surface-2 active:bg-surface-sunken",
        "focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none focus-visible:ring-inset",
        ((active && !selecting) || selected) && "bg-accent hover:bg-accent",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "grid size-thumb flex-none place-items-center rounded-sm",
          selected
            ? "bg-primary text-primary-foreground"
            : selecting
              ? "border-2 border-ink-3 bg-background text-ink-3"
              : "bg-cover-1 text-cover-ink",
        )}
      >
        {selecting ? (
          selected ? (
            <Icon icon={Check} size="lg" />
          ) : null
        ) : (
          <Icon icon={typeIcon[b.type]} size="lg" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-space-1">
        <span className="type-title line-clamp-2">{b.title}</span>
        <span className="type-meta flex flex-wrap items-center gap-x-space-2 gap-y-space-1 text-ink-3">
          {b.type === "note" ? (
            <span className="inline-flex items-center gap-1 text-ink-2">
              <SiteMark bookmark={b} />
              Note
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-ink-2">
              <SiteMark bookmark={b} />
              {b.site}
            </span>
          )}
          <span suppressHydrationWarning>{timeAgo(b.savedAt)}</span>
          {b.processing ? (
            <span className="inline-flex items-center gap-1">
              <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-ink-3" />
              Getting details
            </span>
          ) : b.needsDetails ? (
            <span className="inline-flex items-center gap-1 text-ink-2">
              <Icon icon={CircleAlert} size="sm" className="text-warning" />
              Needs details
            </span>
          ) : null}
        </span>
        {b.match ? <MatchSnippet match={b.match} /> : null}
        <span className="flex flex-wrap items-center gap-x-space-3 gap-y-space-1">
          {b.categories.length ? (
            b.categories.map((c) => (
              <CategoryLabel key={c.name} name={c.name} icon={categoryIcon(c.icon)} />
            ))
          ) : (
            <CategoryLabel name="Inbox" icon={Inbox} />
          )}
        </span>
      </span>
      {b.favorite ? (
        <Icon icon={Star} size="sm" label="Favorite" className="mt-0.5 fill-current text-ink-3" />
      ) : null}
    </button>
  );
}
