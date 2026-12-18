"use client";

import { Folder, Library, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Icon } from "@shoebox/ui/icon";
import { cn } from "@shoebox/ui/lib/utils";

/** The phone's tabs. A place that is a category, or the Categories page, belongs to Categories. */
export type Tab = "library" | "categories";

/** Places that are part of the Library: the Inbox and the Quick filters (spec 1b). */
const LIBRARY_PLACES = new Set(["inbox", "favorites", "archive", "reminders", "trash"]);

/**
 * Which tab a place shows under: the Library, the Inbox and the Quick
 * filters under Library; the Categories page and every category under
 * Categories.
 */
export function tabOf(place: string | null): Tab {
  return place === null || LIBRARY_PLACES.has(place) ? "library" : "categories";
}

// Rediscover (Phase 5), Review (Phase 3) and Insights (Phase 6) join here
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
];

/**
 * The phone's bottom tab bar (spec 1b). Hidden on wide screens, where the
 * sidebar does the same job. A tapped tab lights up at once, before its page
 * arrives, like the sidebar.
 */
export function TabBar({
  current,
  onGo,
}: {
  current: Tab;
  /** A tab was tapped: the place it opens. */
  onGo: (place: string | null) => void;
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
              onGo(t.place);
          }}
          className={cn(
            "type-label flex max-w-tab-w flex-1 flex-col items-center justify-center gap-space-1 rounded-md font-semibold text-ink-3",
            "aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground",
          )}
        >
          <Icon icon={t.icon} size="lg" />
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
