"use client";

import {
  buildTree,
  findCategories,
  flatten,
  pruneTree,
  sortTree,
  type CategoryNode,
} from "@shoebox/core/organize";
import { ChevronRight, ChevronsDownUp, Pin } from "lucide-react";
import Link from "next/link";
import { useId } from "react";
import { Button } from "@shoebox/ui/components/button";
import { Switch } from "@shoebox/ui/components/switch";
import { EmptyState } from "@shoebox/ui/empty-state";
import { LoadingArea } from "@shoebox/ui/shoebox/loading-area";
import { Icon } from "@shoebox/ui/icon";
import { cn } from "@shoebox/ui/lib/utils";
import { SearchField } from "@shoebox/ui/shoebox/search-field";
import { SegmentedControl } from "@shoebox/ui/shoebox/segmented-control";
import { categoryGlyph } from "./category-icon";
import { CategoryContextMenu } from "./category-manager";
import { useFrame } from "./frame";
import type { LibraryCategory } from "./types";
import { useOpenBranches } from "./use-open-branches";

type Sort = "az" | "used" | "recent";

/** What the Categories page is showing: its search, sort and "Show empty". */
export type CategoriesView = { find: string; sort: Sort; showEmpty: boolean };
type Node = CategoryNode<LibraryCategory>;

const SORTS: { value: Sort; label: string }[] = [
  { value: "az", label: "A–Z" },
  { value: "used", label: "Most used" },
  { value: "recent", label: "Recent" },
];

/**
 * The Categories page (spec 4.1; on the phone, the Categories tab): a search
 * box, a sort, a "Show empty" switch, the pinned categories and the tree.
 * Its sort and open branches are its own; the sidebar stays A to Z.
 */
export function CategoriesPage({
  lastUsed,
  early = false,
}: {
  lastUsed: Record<string, string>;
  /** Shown by the frame at once, before the server's page arrives: not faded. */
  early?: boolean;
}) {
  const frame = useFrame();
  const { categories, go, categoriesView, setCategoriesView } = frame;
  const pending = frame.pending && !early;
  const [open, toggle, collapseAll] = useOpenBranches("categories-page");
  // Kept by the frame, so Back from a category finds the page as the owner left it (spec 1b).
  const { find, sort, showEmpty } = categoriesView;
  const setFind = (find: string) => setCategoriesView((v) => ({ ...v, find }));
  const setSort = (sort: Sort) => setCategoriesView((v) => ({ ...v, sort }));
  const setShowEmpty = (showEmpty: boolean) => setCategoriesView((v) => ({ ...v, showEmpty }));
  const switchId = useId();

  const compare: Record<Sort, ((a: LibraryCategory, b: LibraryCategory) => number) | null> = {
    az: null,
    used: (a, b) => b.count - a.count,
    recent: (a, b) => (lastUsed[b.id] ?? "").localeCompare(lastUsed[a.id] ?? ""),
  };
  const by = compare[sort];
  const az = buildTree(categories);
  const sorted = by ? sortTree(az, by) : az;
  // "Show empty" off hides categories with no bookmarks, unless something
  // inside them has some, so nothing loses its place.
  const tree = showEmpty ? sorted : pruneTree(sorted, (c) => c.count > 0);
  const pinnedOrder = new Map(flatten(sorted).map((n, i) => [n.category.id, i]));
  const pinned = flatten(az)
    .filter((n) => n.category.pinned)
    .sort((a, b) =>
      by
        ? (pinnedOrder.get(a.category.id) ?? 0) - (pinnedOrder.get(b.category.id) ?? 0)
        : a.category.name.localeCompare(b.category.name, undefined, { sensitivity: "base" }),
    );
  const found = find.trim() ? findCategories(find, categories) : null;

  const row = (n: Node, label: React.ReactNode = n.category.name) => {
    const c = n.category;
    return (
      <CategoryContextMenu category={c}>
        <Link
          href={`/c/${c.id}`}
          title={n.path}
          onClick={(e) => {
            if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) go(c.id);
          }}
          className="type-body flex min-h-row min-w-0 flex-1 items-center gap-space-3 rounded-sm px-space-2 hover:bg-surface-sunken"
        >
          <Icon {...categoryGlyph(c.icon)} />
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {c.pinned ? <Icon icon={Pin} size="sm" label="Pinned" className="text-ink-3" /> : null}
          <span className="type-meta numbers-tabular text-ink-3">{c.count}</span>
        </Link>
      </CategoryContextMenu>
    );
  };

  const rows = (nodes: Node[]): React.ReactNode =>
    nodes.map((n) => {
      const id = n.category.id;
      const isOpen = open.has(id);
      return (
        <li key={id}>
          <div
            className="flex items-center"
            style={{ paddingLeft: `calc(${n.depth - 1} * var(--space-5))` }}
          >
            {n.children.length ? (
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={`${isOpen ? "Collapse" : "Expand"} ${n.category.name}`}
                onClick={() => toggle(id)}
                className="grid size-control-sm shrink-0 place-items-center rounded-sm text-ink-3 hover:bg-surface-sunken"
              >
                <Icon icon={ChevronRight} size="sm" className={cn(isOpen && "rotate-90")} />
              </button>
            ) : (
              <span className="size-control-sm shrink-0" />
            )}
            {row(n)}
          </div>
          {isOpen && n.children.length ? <ul>{rows(n.children)}</ul> : null}
        </li>
      );
    });

  return (
    <main className="min-h-dvh overflow-y-auto pb-space-12 lg:h-dvh">
      <header className="flex h-bar items-center gap-space-1 px-gutter">
        <h1 className="type-page min-w-0 flex-1 truncate">Categories</h1>
        {open.size && !found ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Collapse all categories"
            title="Collapse all"
            onClick={collapseAll}
          >
            <ChevronsDownUp />
          </Button>
        ) : null}
      </header>
      <div className="flex flex-col gap-space-3 px-gutter pb-space-3">
        <SearchField
          value={find}
          onValueChange={setFind}
          placeholder="Find a category"
          label="Find a category"
        />
        <div className="flex flex-wrap items-center gap-x-space-4 gap-y-space-2">
          <SegmentedControl
            options={SORTS}
            value={sort}
            onValueChange={setSort}
            label="Sort categories"
          />
          <div className="flex items-center gap-space-2">
            <Switch id={switchId} checked={showEmpty} onCheckedChange={setShowEmpty} />
            <label htmlFor={switchId} className="type-control text-ink-2">
              Show empty
            </label>
          </div>
        </div>
      </div>

      <LoadingArea loading={pending}>
        {found ? (
          <ul aria-label="Found categories" className="px-gutter">
            {found.map((n) => (
              <li key={n.category.id} className="flex pl-control-sm">
                {row(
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
            {!found.length ? (
              <li className="type-small px-space-2 text-ink-3">No category matches.</li>
            ) : null}
          </ul>
        ) : categories.length ? (
          <div className="px-gutter">
            {pinned.length ? (
              <>
                <h2 className="type-section px-space-2 pt-space-2 pb-space-1 text-ink-3">Pinned</h2>
                <ul aria-label="Pinned categories">
                  {pinned.map((n) => (
                    <li key={n.category.id} className="flex pl-control-sm">
                      {row(n)}
                    </li>
                  ))}
                </ul>
                <hr className="mx-space-2 my-space-2 border-line" />
              </>
            ) : null}
            <ul aria-label="All categories">{rows(tree)}</ul>
            {!tree.length ? (
              <p className="type-small px-space-2 text-ink-3">
                Every category is empty. Turn on Show empty to see them.
              </p>
            ) : null}
          </div>
        ) : (
          <EmptyState
            drawing="inbox"
            title="No categories yet"
            text="Create one from a bookmark's Details tab."
          />
        )}
      </LoadingArea>
    </main>
  );
}
