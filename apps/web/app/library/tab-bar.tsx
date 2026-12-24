"use client";

import { Folder, Library, ListChecks, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { MouseEvent } from "react";
import { Icon } from "@shoebox/ui/icon";
import { cn } from "@shoebox/ui/lib/utils";

/** The phone's tabs. A place that is a category, or the Categories page, belongs to Categories. */
export type Tab = "library" | "categories" | "review";

/** Places that are part of the Library: the Inbox, Trash and Reminders (spec 1b). */
const LIBRARY_PLACES = new Set(["inbox", "reminders", "trash"]);

/**
 * Which tab a place shows under: the Library (with any filter, such as
 * Favorites or Archived), the Inbox and Trash under Library; the Categories page and every category under
 * Categories; Review under its own tab.
 */
export function tabOf(place: string | null): Tab {
  if (place === "review") return "review";
  return place === null || LIBRARY_PLACES.has(place) ? "library" : "categories";
}

// Rediscover (Phase 5) and Insights (Phase 6) join here
// once they are built (spec 1b: a tab appears with its feature).
const TABS: { tab: Tab; label: string; href: string; icon: LucideIcon; place: string | null }[] = [
  { tab: "library", label: "Library", href: "/", icon: Library, place: null },
  {
    tab: "categories",
    label: "Categories",
    href: "/categories",
    icon: Folder,
    place: "categories",
  },
  { tab: "review", label: "Review", href: "/review", icon: ListChecks, place: "review" },
];

/**
 * The phone's bottom tab bar (spec 1b). Hidden on wide screens, where the
 * sidebar does the same job. A tapped tab lights up at once, before its page
 * arrives, like the sidebar.
 */
export function TabBar({
  current,
  reviewCount = 0,
  onGo,
}: {
  current: Tab;
  /** Suggestions waiting in Review, shown as a badge on its tab (spec 1b). */
  reviewCount?: number;
  /** A tab was tapped: the place it opens. */
  onGo: (place: string | null, e: MouseEvent) => void;
}) {
  return (
    <nav
      aria-label="Tabs"
      className="fixed inset-x-0 bottom-0 z-(--z-tabbar) flex h-tabbar justify-around border-t bg-surface px-space-2 pt-space-1 pb-[calc(var(--space-1)+env(safe-area-inset-bottom,0px))] lg:hidden"
    >
      {TABS.map((t) => (
        <Link
          key={t.tab}
          href={t.href}
          // Fetch each tab's page as soon as the bar shows, so a tap opens it
          // at once instead of waiting for the server (the owner found the first
          // tap on Categories slow).
          prefetch
          aria-current={current === t.tab ? "page" : undefined}
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0)
              onGo(t.place, e);
          }}
          className={cn(
            "type-label flex max-w-tab-w flex-1 flex-col items-center justify-center gap-space-1 rounded-md font-semibold text-ink-3",
            "aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground",
          )}
        >
          <span className="relative">
            <Icon icon={t.icon} size="lg" />
            {t.tab === "review" && reviewCount > 0 ? (
              <span
                aria-label={`${reviewCount} waiting`}
                className="type-meta numbers-tabular absolute -top-space-1 -right-space-3 min-w-space-4 rounded-full bg-ai-soft px-space-1 text-center font-semibold text-ai"
              >
                {reviewCount > 99 ? "99+" : reviewCount}
              </span>
            ) : null}
          </span>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
