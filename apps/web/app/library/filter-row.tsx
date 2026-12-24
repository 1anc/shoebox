"use client";

import {
  Archive,
  Calendar,
  CircleAlert,
  Globe,
  Hash,
  MessageSquare,
  SlidersHorizontal,
  Star,
  StickyNote,
  type LucideIcon,
} from "lucide-react";
import {
  contentTypes,
  countFilters,
  dateLabel,
  noFilters,
  type ContentType,
  type Filters,
} from "@shoebox/core/search/filters";
import { useEffect, useRef, useState, type MouseEvent, type RefObject } from "react";
import { Chip } from "@shoebox/ui/shoebox/chip";
import { typeIcon, type BookmarkType } from "@shoebox/ui/shoebox/type-icon";
import { categoryIcon } from "./category-icon";
import { useFrame } from "./frame";
import type { LibraryCategory, LibraryTag } from "./types";

/** The icon for a content type ("other" shows as a plain link). */
export function contentTypeIcon(t: ContentType): LucideIcon {
  return typeIcon[(t === "other" ? "link" : t) as BookmarkType];
}

type ActiveChip = { key: string; label: string; icon: LucideIcon; without: Filters };

/** Every filter that is on, as a chip that removes it (spec 5.2). */
export function activeChips(
  f: Filters,
  categories: LibraryCategory[],
  tags: Pick<LibraryTag, "id" | "name">[] = [],
): ActiveChip[] {
  const out: ActiveChip[] = [];
  for (const id of f.categories) {
    const c = categories.find((x) => x.id === id);
    out.push({
      key: `cat-${id}`,
      label: c?.name ?? "Category",
      icon: categoryIcon(c?.icon),
      without: { ...f, categories: f.categories.filter((x) => x !== id) },
    });
  }
  for (const id of f.tags) {
    out.push({
      key: `tag-${id}`,
      label: tags.find((x) => x.id === id)?.name ?? "Tag",
      icon: Hash,
      without: { ...f, tags: f.tags.filter((x) => x !== id) },
    });
  }
  for (const t of f.types) {
    out.push({
      key: `type-${t}`,
      label: contentTypes.find((c) => c.value === t)?.label ?? t,
      icon: contentTypeIcon(t),
      without: { ...f, types: f.types.filter((x) => x !== t) },
    });
  }
  for (const s of f.sites) {
    out.push({
      key: `site-${s}`,
      label: s,
      icon: s.startsWith("r/") ? MessageSquare : Globe,
      without: { ...f, sites: f.sites.filter((x) => x !== s) },
    });
  }
  if (f.date) {
    out.push({
      key: "date",
      label: dateLabel(f.date),
      icon: Calendar,
      without: { ...f, date: null },
    });
  }
  if (f.favorite) {
    out.push({
      key: "favorite",
      label: "Favorites",
      icon: Star,
      without: { ...f, favorite: false },
    });
  }
  if (f.notes) {
    out.push({
      key: "notes",
      label: "Has notes",
      icon: StickyNote,
      without: { ...f, notes: false },
    });
  }
  if (f.needs) {
    out.push({
      key: "needs",
      label: "Needs details",
      icon: CircleAlert,
      without: { ...f, needs: false },
    });
  }
  if (f.archived) {
    out.push({
      key: "archived",
      label: "Archived",
      icon: Archive,
      without: { ...f, archived: false },
    });
  }
  return out;
}

/**
 * One-tap filters (the prototype's quick chips). They always stay in the row,
 * so several can be stacked: one that is on turns green with an ×, in place
 * (the owner, 2026-12-23). Each adds itself to the filters already on.
 */
const quick: { key: string; label: string; icon: LucideIcon; add: (f: Filters) => Filters }[] = [
  { key: "favorite", label: "Favorites", icon: Star, add: (f) => ({ ...f, favorite: true }) },
  {
    key: "type-reddit",
    label: "Reddit",
    icon: MessageSquare,
    add: (f) => ({ ...f, types: [...f.types, "reddit"] }),
  },
  { key: "notes", label: "Has notes", icon: StickyNote, add: (f) => ({ ...f, notes: true }) },
  { key: "needs", label: "Needs details", icon: CircleAlert, add: (f) => ({ ...f, needs: true }) },
];
const quickKeys = new Set(quick.map((q) => q.key));

/**
 * The row under the search box (spec 5.2): the Filters button with how many
 * are on, a chip per filter (tap to remove) and Clear all. Chips show no
 * counts (design-decisions.md): the "16 bookmarks" line shows the effect.
 */
export function FilterRow({
  filters,
  categories,
  onChange,
  onOpenPanel,
}: {
  filters: Filters;
  categories: LibraryCategory[];
  onChange: (next: Filters) => void;
  onOpenPanel: () => void;
}) {
  const { tags } = useFrame();
  const chips = activeChips(filters, categories, tags);
  const on = countFilters(filters);
  // Clear all disappears once pressed: keyboard focus moves to Filters.
  const filtersButton = useRef<HTMLButtonElement>(null);
  // One row that scrolls sideways (the owner's pick, 2026-12-24): a fade at
  // the right edge shows there is more, and a tapped chip slides fully into view.
  const scroller = useRef<HTMLDivElement>(null);
  const more = useMoreToTheRight(scroller);
  const showTapped = (e: MouseEvent) => {
    const chip = (e.target as Element).closest("button");
    requestAnimationFrame(() =>
      chip?.isConnected ? chip.scrollIntoView({ block: "nearest", inline: "nearest" }) : null,
    );
  };
  return (
    <div className="relative">
      <div
        ref={scroller}
        role="toolbar"
        aria-label="Filters"
        onClickCapture={showTapped}
        className="-mx-gutter flex items-center gap-space-2 overflow-x-auto scroll-px-gutter px-gutter pt-space-3 pb-space-1 [scrollbar-width:none]"
      >
        <Chip
          variant="quiet"
          ref={filtersButton}
          label="Filters"
          icon={SlidersHorizontal}
          count={on || undefined}
          aria-label={on ? `Filters, ${on} on` : "Filters"}
          aria-haspopup="dialog"
          aria-pressed={undefined}
          onClick={onOpenPanel}
        />
        {chips
          .filter((c) => !quickKeys.has(c.key))
          .map((c) => (
            <Chip
              key={c.key}
              variant="quiet"
              selected
              removable
              label={c.label}
              icon={c.icon}
              aria-pressed={undefined}
              aria-label={`Remove filter ${c.label}`}
              onClick={() => onChange(c.without)}
            />
          ))}
        {quick.map((q) => {
          const active = chips.find((c) => c.key === q.key);
          return active ? (
            <Chip
              key={q.key}
              variant="quiet"
              selected
              removable
              label={q.label}
              icon={q.icon}
              aria-pressed={undefined}
              aria-label={`Remove filter ${q.label}`}
              onClick={() => onChange(active.without)}
            />
          ) : (
            <Chip
              key={q.key}
              variant="quiet"
              label={q.label}
              icon={q.icon}
              onClick={() => onChange(q.add(filters))}
            />
          );
        })}
        {chips.length ? (
          <Chip
            variant="quiet"
            label="Clear all"
            aria-pressed={undefined}
            onClick={() => {
              onChange(noFilters);
              filtersButton.current?.focus();
            }}
          />
        ) : null}
      </div>
      <div
        aria-hidden
        data-more={more || undefined}
        className="pointer-events-none absolute inset-y-0 -right-gutter w-space-8 bg-linear-to-r from-transparent to-(--bg) opacity-0 transition-opacity data-more:opacity-100"
      />
    </div>
  );
}

/** Whether a row that scrolls sideways has more out of sight on the right. */
function useMoreToTheRight(ref: RefObject<HTMLDivElement | null>): boolean {
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setMore(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
    check();
    el.addEventListener("scroll", check, { passive: true });
    const sizes = new ResizeObserver(check);
    sizes.observe(el);
    for (const child of el.children) sizes.observe(child);
    const changes = new MutationObserver(() => {
      for (const child of el.children) sizes.observe(child);
      check();
    });
    changes.observe(el, { childList: true });
    return () => {
      el.removeEventListener("scroll", check);
      sizes.disconnect();
      changes.disconnect();
    };
  }, [ref]);
  return more;
}
