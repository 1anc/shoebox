"use client";

import { Archive, Calendar, CircleAlert, Star, StickyNote, type LucideIcon } from "lucide-react";
import { useEffect, useId, useMemo, useState, useSyncExternalStore } from "react";
import { buildTree, findCategories, flatten } from "@shoebox/core/organize";
import {
  contentTypes,
  datePresets,
  filterParams,
  isDateFilter,
  noFilters,
  type Filters,
} from "@shoebox/core/search/filters";
import { Button } from "@shoebox/ui/components/button";
import { Input } from "@shoebox/ui/components/input";
import { Label } from "@shoebox/ui/components/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@shoebox/ui/components/sheet";
import { Switch } from "@shoebox/ui/components/switch";
import { Icon } from "@shoebox/ui/icon";
import { cn } from "@shoebox/ui/lib/utils";
import { Chip } from "@shoebox/ui/shoebox/chip";
import { SearchField } from "@shoebox/ui/shoebox/search-field";
import { categoryIcon } from "./category-icon";
import { loadFilterCounts } from "./filter-actions";
import type { FilterCounts } from "./filter-counts";
import { contentTypeIcon } from "./filter-row";
import type { Place } from "./load";
import type { LibraryCategory } from "./types";

/** Sites shown before searching; the rest are found by typing. */
const SITES_SHOWN = 12;

/** The width where the sidebar shows (Tailwind lg). */
const WIDE = "(min-width: 64rem)";

/** Opens as a side panel on a wide screen, a bottom sheet on a phone (spec 5.2). */
function useWide(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(WIDE);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/**
 * The Filters panel (spec 5.2). Every option shows how many bookmarks it
 * would give (FILT-2), and a change applies to the list at once.
 */
export function FiltersPanel({
  open,
  onOpenChange,
  place,
  query,
  filters,
  categories,
  onChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  place: Place;
  query: string;
  filters: Filters;
  categories: LibraryCategory[];
  onChange: (next: Filters) => void;
}) {
  const wide = useWide();
  const counts = useCounts(open, place, query, filters);
  const [siteQ, setSiteQ] = useState("");
  const [catQ, setCatQ] = useState("");
  const [picking, setPicking] = useState(false);

  const toggle = <T,>(list: T[], v: T) =>
    list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

  // Categories: all of them in the Library, those inside the open category,
  // none in the Inbox (its bookmarks have no category).
  const catRows = useMemo(() => {
    if (place.kind === "inbox") return [];
    let tree = buildTree(categories);
    if (place.kind === "category") {
      tree = flatten(tree).find((n) => n.category.id === place.id)?.children ?? [];
    }
    const inside = new Set(flatten(tree).map((n) => n.category.id));
    const q = catQ.trim();
    const rows = q
      ? findCategories(q, categories).filter((n) => inside.has(n.category.id))
      : flatten(tree);
    const top = Math.min(...rows.map((n) => n.depth));
    return rows.map((n) => ({ ...n, depth: q ? 0 : n.depth - top }));
  }, [categories, place, catQ]);

  const sites = useMemo(() => {
    const all = counts?.sites ?? [];
    const q = siteQ.trim().toLowerCase();
    const picked = filters.sites.map(
      (s) => all.find((x) => x.site.toLowerCase() === s.toLowerCase()) ?? { site: s, n: 0 },
    );
    const others = all.filter(
      (x) => !filters.sites.some((s) => s.toLowerCase() === x.site.toLowerCase()),
    );
    return [
      ...picked,
      ...(q ? others.filter((x) => x.site.toLowerCase().includes(q)) : others).slice(
        0,
        q ? 40 : SITES_SHOWN,
      ),
    ];
  }, [counts, siteQ, filters.sites]);

  const n = (v: number | undefined) => (counts ? (v ?? 0) : undefined);
  const range = filters.date && /\.\./.test(filters.date) ? filters.date.split("..") : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={wide ? "right" : "bottom"}
        className={cn("gap-0", wide ? "w-(--detail-w) sm:max-w-none" : "max-h-dvh rounded-t-lg")}
      >
        <SheetHeader className="border-b border-line">
          <SheetTitle className="type-title">Filters</SheetTitle>
          <SheetDescription className="sr-only">
            Choose what the list shows. Each option shows how many bookmarks it gives.
          </SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-space-6 overflow-y-auto p-space-4">
          <Section title="Show only">
            <ul className="flex flex-col">
              {place.kind !== "favorites" ? (
                <ToggleRow
                  label="Favorites"
                  icon={Star}
                  count={n(counts?.favorites)}
                  checked={filters.favorite}
                  onChange={(v) => onChange({ ...filters, favorite: v })}
                />
              ) : null}
              <ToggleRow
                label="Has notes"
                icon={StickyNote}
                count={n(counts?.notes)}
                checked={filters.notes}
                onChange={(v) => onChange({ ...filters, notes: v })}
              />
              <ToggleRow
                label="Needs details"
                icon={CircleAlert}
                count={n(counts?.needs)}
                checked={filters.needs}
                onChange={(v) => onChange({ ...filters, needs: v })}
              />
              {place.kind !== "archive" ? (
                <ToggleRow
                  label="Archived"
                  icon={Archive}
                  count={n(counts?.archived)}
                  checked={filters.archived}
                  onChange={(v) => onChange({ ...filters, archived: v })}
                />
              ) : null}
            </ul>
          </Section>

          <Section title="Content type">
            <div className="flex flex-wrap gap-space-2">
              {contentTypes.map((t) => (
                <Chip
                  key={t.value}
                  label={t.label}
                  icon={contentTypeIcon(t.value)}
                  count={n(counts?.types[t.value])}
                  selected={filters.types.includes(t.value)}
                  onClick={() => onChange({ ...filters, types: toggle(filters.types, t.value) })}
                />
              ))}
            </div>
          </Section>

          <Section title="Saved">
            <div className="flex flex-wrap gap-space-2">
              {datePresets.map((d) => (
                <Chip
                  key={d.value}
                  label={d.label}
                  count={n(counts?.date[d.value])}
                  selected={filters.date === d.value}
                  onClick={() =>
                    onChange({ ...filters, date: filters.date === d.value ? null : d.value })
                  }
                />
              ))}
              <Chip
                label="Pick dates"
                icon={Calendar}
                selected={picking || !!range}
                aria-expanded={picking}
                onClick={() => setPicking((p) => !p)}
              />
            </div>
            {picking ? (
              <DateRange
                initial={range}
                onApply={(from, to) => {
                  const value = `${from}..${to}`;
                  if (isDateFilter(value)) onChange({ ...filters, date: value });
                  setPicking(false);
                }}
              />
            ) : null}
          </Section>

          <Section title="Sites and subreddits">
            <SearchField
              value={siteQ}
              onValueChange={setSiteQ}
              placeholder="Search sites"
              label="Search sites and subreddits"
            />
            <div className="flex flex-wrap gap-space-2">
              {sites.map((s) => (
                <Chip
                  key={s.site}
                  label={s.site}
                  count={n(s.n)}
                  selected={filters.sites.some((x) => x.toLowerCase() === s.site.toLowerCase())}
                  onClick={() => {
                    const on = filters.sites.some((x) => x.toLowerCase() === s.site.toLowerCase());
                    onChange({
                      ...filters,
                      sites: on
                        ? filters.sites.filter((x) => x.toLowerCase() !== s.site.toLowerCase())
                        : [...filters.sites, s.site],
                    });
                  }}
                />
              ))}
              {counts && !sites.length ? (
                <p className="type-small text-ink-3">No site matches</p>
              ) : null}
            </div>
          </Section>

          {place.kind !== "inbox" ? (
            <Section title="Categories">
              <SearchField
                value={catQ}
                onValueChange={setCatQ}
                placeholder="Find a category"
                label="Find a category to filter by"
              />
              <ul className="flex flex-col" aria-label="Categories to filter by">
                {catRows.map(({ category: c, depth, path }) => {
                  const on = filters.categories.includes(c.id);
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          onChange({ ...filters, categories: toggle(filters.categories, c.id) })
                        }
                        className={cn(
                          "type-body flex min-h-row w-full items-center gap-space-2 rounded-sm px-space-2 text-left hover:bg-surface-2",
                          on && "bg-surface-2 font-medium",
                        )}
                        style={{
                          paddingInlineStart: `calc(var(--space-2) + ${depth} * var(--space-4))`,
                        }}
                      >
                        <Icon icon={categoryIcon(c.icon)} />
                        <span className="min-w-0 flex-1 truncate">
                          {catQ.trim() ? path : c.name}
                        </span>
                        <span className="numbers-tabular type-small text-ink-3">
                          {n(counts?.categories[c.id])}
                        </span>
                      </button>
                    </li>
                  );
                })}
                {!catRows.length ? (
                  <li className="type-small text-ink-3">
                    {catQ.trim() ? "No category matches" : "No categories here"}
                  </li>
                ) : null}
              </ul>
            </Section>
          ) : null}
        </div>
        <SheetFooter className="flex-row border-t border-line">
          <Button variant="ghost" onClick={() => onChange(noFilters)}>
            Clear all
          </Button>
          <Button className="flex-1" onClick={() => onOpenChange(false)}>
            {counts
              ? `Show ${counts.total} ${counts.total === 1 ? "bookmark" : "bookmarks"}`
              : "Show bookmarks"}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-space-2">
      <h3 id={id} className="type-section">
        {title}
      </h3>
      {children}
    </section>
  );
}

function ToggleRow({
  label,
  icon,
  count,
  checked,
  onChange,
}: {
  label: string;
  icon: LucideIcon;
  count: number | undefined;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <li className="flex min-h-row items-center gap-space-2">
      <Icon icon={icon} />
      <Label htmlFor={id} className="type-body flex-1 font-normal">
        {label}
      </Label>
      <span
        className="numbers-tabular type-small text-ink-3"
        aria-label={`${count ?? "…"} bookmarks`}
      >
        {count}
      </span>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </li>
  );
}

/** Two dates, both days included. Uses the browser's own date picker. */
function DateRange({
  initial,
  onApply,
}: {
  initial: string[] | null;
  onApply: (from: string, to: string) => void;
}) {
  const [from, setFrom] = useState(initial?.[0] ?? "");
  const [to, setTo] = useState(initial?.[1] ?? "");
  const ok = !!from && !!to && from <= to;
  return (
    <div className="flex flex-wrap items-end gap-space-2">
      <Label className="type-small flex flex-col items-start gap-space-1">
        From
        <Input
          type="date"
          value={from}
          max={to || undefined}
          onChange={(e) => setFrom(e.target.value)}
        />
      </Label>
      <Label className="type-small flex flex-col items-start gap-space-1">
        To
        <Input
          type="date"
          value={to}
          min={from || undefined}
          onChange={(e) => setTo(e.target.value)}
        />
      </Label>
      <Button variant="secondary" disabled={!ok} onClick={() => onApply(from, to)}>
        Use these dates
      </Button>
    </div>
  );
}

/**
 * The counts for the panel, asked for when it opens and again after every
 * change while it is open. An older answer that arrives late is ignored.
 */
function useCounts(open: boolean, place: Place, query: string, filters: Filters) {
  const [counts, setCounts] = useState<FilterCounts | null>(null);
  const key = filterParams(filters, { q: query }).toString();
  const placeKey = place.kind === "category" ? place.id : place.kind;
  useEffect(() => {
    if (!open) return;
    let current = true;
    loadFilterCounts(place, key).then((r) => {
      if (current && !("error" in r)) setCounts(r);
    });
    return () => {
      current = false;
    };
    // `place` is the same while placeKey is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key, placeKey]);
  return counts;
}
