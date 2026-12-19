"use client";

import { buildTree, findCategories, flatten, type CategoryNode } from "@shoebox/core/organize";
import {
  Archive,
  ChevronRight,
  ChevronsDownUp,
  Inbox,
  Library,
  ListChecks,
  Pin,
  Plus,
  Search,
  Star,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Icon } from "@shoebox/ui/icon";
import { cn } from "@shoebox/ui/lib/utils";
import { Logo } from "@shoebox/ui/logo";
import { categoryGlyph } from "./category-icon";
import { CategoryContextMenu } from "./category-manager";
import type { LibraryCategory, PlaceCounts } from "./types";
import { useOpenBranches } from "./use-open-branches";

const linkClass =
  "type-control flex min-h-control-sm w-full items-center gap-space-3 rounded-sm px-space-2 text-ink-2 hover:bg-surface-sunken aria-[current=page]:bg-surface aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:shadow-xs";

function SideLink({
  href,
  label,
  icon,
  count,
  countClass,
  pinned,
  current,
  title,
  onGo,
}: {
  href: string;
  label: React.ReactNode;
  icon?: LucideIcon;
  count?: number;
  /** Shows a pin before the count (only on pinned rows, design-decisions.md). */
  pinned?: boolean;
  /** Colours the count, such as the AI colour for Review. */
  countClass?: string;
  current: boolean;
  title?: string;
  onGo?: () => void;
}) {
  return (
    <Link
      href={href}
      onClick={(e) => {
        // A plain click navigates here; a new-tab click leaves this page alone.
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) onGo?.();
      }}
      aria-current={current ? "page" : undefined}
      className={linkClass}
      title={title}
    >
      {icon ? <Icon icon={icon} /> : null}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {pinned ? <Icon icon={Pin} size="sm" label="Pinned" className="text-ink-3" /> : null}
      {count !== undefined ? (
        <span className={cn("type-meta numbers-tabular text-ink-3", countClass)}>{count}</span>
      ) : null}
    </Link>
  );
}

/**
 * The desktop sidebar (spec 1b and 4.1): the app name and "+ New", Library,
 * Quick filters (Favorites, Archive and Trash; Reminders come with their
 * feature), then Categories: the Inbox, pinned categories above a line, and
 * the full collapsible tree, always A to Z. Review shows how many AI
 * suggestions wait. Rediscover, Insights and Settings are added by their own
 * Issues.
 */
export function Sidebar({
  counts,
  categories,
  reviewCount = 0,
  activeId,
  onNew,
  onGo,
}: {
  counts: PlaceCounts;
  categories: LibraryCategory[];
  /** Suggestions waiting in Review (spec 4.4). */
  reviewCount?: number;
  /** The open category, "inbox", a quick filter ("favorites", "archive", "trash"), "categories" (the Categories page), "review", or null for the Library. */
  activeId: string | null;
  onNew: () => void;
  /** Called when a place is clicked, before its page arrives ("inbox", "categories", an id, or null). */
  onGo: (id: string | null) => void;
}) {
  const [open, toggle, collapseAll] = useOpenBranches();
  const [finding, setFinding] = useState(false);
  const [find, setFind] = useState("");
  const byId = new Map(categories.map((c) => [c.id, c]));
  const tree = buildTree(categories);
  // Pinned categories, A to Z (flatten keeps the tree's A to Z order per level).
  const pinned = flatten(tree)
    .filter((n) => n.category.pinned)
    .sort((a, b) =>
      a.category.name.localeCompare(b.category.name, undefined, { sensitivity: "base" }),
    );

  const link = (n: CategoryNode<LibraryCategory>, label: React.ReactNode = n.category.name) => (
    <CategoryContextMenu category={n.category}>
      <SideLink
        href={`/c/${n.category.id}`}
        label={label}
        {...categoryGlyph(n.category.icon)}
        count={byId.get(n.category.id)?.count}
        pinned={n.category.pinned}
        current={activeId === n.category.id}
        title={n.path}
        onGo={() => onGo(n.category.id)}
      />
    </CategoryContextMenu>
  );

  const rows = (nodes: CategoryNode<LibraryCategory>[]): React.ReactNode =>
    nodes.map((n) => {
      const id = n.category.id;
      const isOpen = open.has(id);
      return (
        <li key={id}>
          <div
            className="flex items-center"
            style={{ paddingLeft: `calc(${n.depth - 1} * var(--space-4))` }}
          >
            {n.children.length ? (
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={`${isOpen ? "Collapse" : "Expand"} ${n.category.name}`}
                onClick={() => toggle(id)}
                className="grid size-space-6 shrink-0 place-items-center rounded-sm text-ink-3 hover:bg-surface-sunken"
              >
                <Icon icon={ChevronRight} size="sm" className={cn(isOpen && "rotate-90")} />
              </button>
            ) : (
              <span className="size-space-6 shrink-0" />
            )}
            {link(n)}
          </div>
          {isOpen && n.children.length ? <ul>{rows(n.children)}</ul> : null}
        </li>
      );
    });

  const found = finding ? findCategories(find, categories) : [];
  return (
    <nav
      aria-label="Main"
      className="hidden flex-col gap-space-1 overflow-y-auto border-r bg-surface-2 p-space-3 lg:flex"
    >
      <div className="type-heading flex items-center gap-space-2 px-space-2 pt-space-2 pb-space-3">
        <Logo className="size-8" decorative />
        Shoebox
      </div>
      <Button className="mt-space-3 w-full" onClick={onNew}>
        <Plus /> New
      </Button>
      <div className="type-section px-space-2 pt-space-4 pb-space-1 text-ink-3">Browse</div>
      <SideLink
        href="/"
        label="Library"
        icon={Library}
        count={counts.library}
        current={activeId === null}
        onGo={() => onGo(null)}
      />
      <SideLink
        href="/review"
        label="Review"
        icon={ListChecks}
        count={reviewCount || undefined}
        countClass="font-semibold text-ai"
        current={activeId === "review"}
        onGo={() => onGo("review")}
      />

      <div className="type-section px-space-2 pt-space-4 pb-space-1 text-ink-3">Quick filters</div>
      <SideLink
        href="/favorites"
        label="Favorites"
        icon={Star}
        count={counts.favorites}
        current={activeId === "favorites"}
        onGo={() => onGo("favorites")}
      />
      <SideLink
        href="/archive"
        label="Archive"
        icon={Archive}
        count={counts.archive}
        current={activeId === "archive"}
        onGo={() => onGo("archive")}
      />
      <SideLink
        href="/trash"
        label="Trash"
        icon={Trash2}
        count={counts.trash}
        current={activeId === "trash"}
        onGo={() => onGo("trash")}
      />

      <div className="type-section flex items-center pt-space-4 pb-space-1 pl-space-2 text-ink-3">
        {/* The heading opens the Categories page (spec 4.1). */}
        <Link
          href="/categories"
          aria-current={activeId === "categories" ? "page" : undefined}
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0)
              onGo("categories");
          }}
          className="-ml-space-1 flex-1 rounded-sm px-space-1 hover:text-ink aria-[current=page]:text-ink"
        >
          <span className="numbers-tabular">{categories.length}</span> Categories
        </Link>
        {open.size && !finding ? (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Collapse all categories"
            title="Collapse all"
            onClick={collapseAll}
          >
            <ChevronsDownUp />
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={finding ? "Close search" : "Find a category"}
          aria-expanded={finding}
          onClick={() => {
            setFinding((f) => !f);
            setFind("");
          }}
        >
          {finding ? <X /> : <Search />}
        </Button>
      </div>
      {finding ? (
        <>
          <input
            autoFocus
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Find a category"
            aria-label="Find a category"
            className="type-small h-control-sm rounded-md border border-input bg-background px-space-2 shadow-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <ul aria-label="Found categories">
            {found.map((n) => (
              <li key={n.category.id}>
                {link(
                  n,
                  <>
                    {n.depth > 1 ? (
                      <span className="text-ink-3">{n.path.slice(0, -n.category.name.length)}</span>
                    ) : null}
                    {n.category.name}
                  </>,
                )}
              </li>
            ))}
            {find.trim() && !found.length ? (
              <li className="type-small px-space-2 text-ink-3">No category matches.</li>
            ) : null}
          </ul>
        </>
      ) : (
        <>
          <div className="pl-space-6">
            <SideLink
              href="/inbox"
              label="Inbox"
              icon={Inbox}
              count={counts.inbox}
              current={activeId === "inbox"}
              onGo={() => onGo("inbox")}
            />
          </div>
          {pinned.length ? (
            <>
              <ul aria-label="Pinned categories">
                {pinned.map((n) => (
                  <li key={n.category.id} className="pl-space-6">
                    {link(n)}
                  </li>
                ))}
              </ul>
              <hr className="mx-space-2 my-space-1 border-line" />
            </>
          ) : null}
          <ul aria-label="Categories">{rows(tree)}</ul>
        </>
      )}
      <Link
        href="/import"
        className="type-small mt-auto px-space-2 pt-space-4 text-ink-3 hover:text-ink"
      >
        Import from Raindrop
      </Link>
    </nav>
  );
}
