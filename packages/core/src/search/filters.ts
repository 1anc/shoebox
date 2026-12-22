/**
 * Filters and sort (spec 5.2 and 5.3), part of the `search` module.
 *
 * Filters live in the page address (?type=video&date=week), so a filtered
 * list survives a reload and Back. The database does the filtering and the
 * counting (filter_bookmarks and filter_counts in the filters migration);
 * this file turns the address into what those functions take, and back.
 */

/** A bookmark's content type, as the database stores it. */
export type ContentType = "article" | "video" | "image" | "pdf" | "reddit" | "note" | "other";

/** The content types in the order the Filters panel shows them, with their names. */
export const contentTypes: { value: ContentType; label: string }[] = [
  { value: "article", label: "Articles" },
  { value: "video", label: "Videos" },
  { value: "reddit", label: "Reddit" },
  { value: "image", label: "Images" },
  { value: "pdf", label: "PDFs" },
  { value: "note", label: "Notes" },
  { value: "other", label: "Links" },
];

export type DatePreset = "today" | "week" | "month" | "year";

export const datePresets: { value: DatePreset; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
];

export type Filters = {
  /** Category ids: a bookmark in any of them (or inside them) passes. */
  categories: string[];
  /** Tag ids: a bookmark with any of them passes. */
  tags: string[];
  types: ContentType[];
  /** Site names and subreddits ("r/homelab"). */
  sites: string[];
  /** A preset, a year ("2021") or a range ("2024-01-01..2024-03-31"). */
  date: string | null;
  /** Only starred bookmarks. */
  favorite: boolean;
  notes: boolean;
  needs: boolean;
  archived: boolean;
};

export const noFilters: Filters = {
  categories: [],
  tags: [],
  types: [],
  sites: [],
  date: null,
  favorite: false,
  notes: false,
  needs: false,
  archived: false,
};

/**
 * The sorts built so far (spec 5.3). "Manual order" arrives with dragging;
 * until then it isn't offered. "best" (Best match) exists only while
 * searching, and is what a new search starts with.
 */
export type Sort = "best" | "newest" | "oldest" | "opened" | "title" | "random";

/** The extra sort offered while searching, first in the menu. */
export const bestMatch: { value: Sort; label: string } = { value: "best", label: "Best match" };

export const sorts: { value: Sort; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "oldest", label: "Oldest" },
  { value: "opened", label: "Last opened" },
  { value: "title", label: "Title" },
  { value: "random", label: "Random" },
];

const RANGE = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/;
const YEAR = /^(19|20)\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Whether a date filter is one the database understands. */
export function isDateFilter(value: string): boolean {
  if (datePresets.some((p) => p.value === value) || YEAR.test(value)) return true;
  const m = RANGE.exec(value);
  return !!m && isDay(m[1]!) && isDay(m[2]!) && m[1]! <= m[2]!;
}

function isDay(day: string): boolean {
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

type Params = URLSearchParams | Record<string, string | string[] | undefined>;

function all(params: Params, key: string): string[] {
  if (params instanceof URLSearchParams) return params.getAll(key);
  const v = params[key];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

const unique = <T>(list: T[]) => [...new Set(list)];

/** The filters in a page address. Anything it doesn't understand is left out. */
export function readFilters(params: Params): Filters {
  const date = all(params, "date")[0] ?? "";
  return {
    categories: unique(all(params, "cat").filter((id) => UUID.test(id) || /^[a-z0-9-]+$/.test(id))),
    tags: unique(all(params, "tag").filter((id) => UUID.test(id) || /^[a-z0-9-]+$/.test(id))),
    types: unique(
      all(params, "type").filter((t): t is ContentType => contentTypes.some((c) => c.value === t)),
    ),
    sites: unique(
      all(params, "site")
        .map((s) => s.trim())
        .filter((s) => s && s.length <= 200),
    ),
    date: isDateFilter(date) ? date : null,
    favorite: all(params, "favorite")[0] === "1",
    notes: all(params, "notes")[0] === "1",
    needs: all(params, "needs")[0] === "1",
    archived: all(params, "archived")[0] === "1",
  };
}

/** The sort in a page address, or null when it doesn't choose one. */
export function readSort(params: Params): Sort | null {
  const s = all(params, "sort")[0];
  return s === "best" || sorts.some((x) => x.value === s) ? (s as Sort) : null;
}

/**
 * The page address for these filters, keeping the search words and the sort.
 * Everything else in `params` is dropped.
 */
export function filterParams(
  filters: Filters,
  keep: { q?: string; sort?: Sort | null; shuffle?: string } = {},
): URLSearchParams {
  const p = new URLSearchParams();
  if (keep.q) p.set("q", keep.q);
  for (const id of filters.categories) p.append("cat", id);
  for (const id of filters.tags) p.append("tag", id);
  for (const t of filters.types) p.append("type", t);
  for (const s of filters.sites) p.append("site", s);
  if (filters.date) p.set("date", filters.date);
  if (filters.favorite) p.set("favorite", "1");
  if (filters.notes) p.set("notes", "1");
  if (filters.needs) p.set("needs", "1");
  if (filters.archived) p.set("archived", "1");
  if (keep.sort) p.set("sort", keep.sort);
  if (keep.sort === "random" && keep.shuffle) p.set("shuffle", keep.shuffle);
  return p;
}

/** How many filters are on; the Filters button shows it. */
export function countFilters(f: Filters): number {
  return (
    f.categories.length +
    f.tags.length +
    f.types.length +
    f.sites.length +
    (f.date ? 1 : 0) +
    (f.favorite ? 1 : 0) +
    (f.notes ? 1 : 0) +
    (f.needs ? 1 : 0) +
    (f.archived ? 1 : 0)
  );
}

/** Where a list is: the whole Library, the Inbox, or one category. */
export type FilterPlace = "library" | "inbox" | { category: string };

/** What the database functions take (see the filters migration). */
export function toDatabaseFilters(f: Filters, place: FilterPlace, timeZone: string) {
  return {
    place: typeof place === "string" ? place : place.category,
    categories: f.categories.filter((id) => UUID.test(id)),
    tags: f.tags.filter((id) => UUID.test(id)),
    types: f.types,
    sites: f.sites,
    date: f.date ?? "",
    tz: timeZone,
    favorite: f.favorite,
    notes: f.notes,
    needs: f.needs,
    archived: f.archived,
  };
}

/** A time zone the database knows, or UTC. */
export function safeTimeZone(tz: string | undefined): string {
  if (!tz) return "UTC";
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(tz) ? tz : "UTC";
  } catch {
    return "UTC";
  }
}

/** A date filter in words, for its chip: "This week", "2021", "1 Jan – 31 Mar 2024". */
export function dateLabel(date: string): string {
  const preset = datePresets.find((p) => p.value === date);
  if (preset) return preset.label;
  const m = RANGE.exec(date);
  if (!m) return date;
  const fmt = (day: string, withYear: boolean) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: withYear ? "numeric" : undefined,
      timeZone: "UTC",
    });
  const [from, to] = [m[1]!, m[2]!];
  if (from === to) return fmt(from, true);
  return `${fmt(from, from.slice(0, 4) !== to.slice(0, 4))} – ${fmt(to, true)}`;
}

/**
 * Typed shortcuts (spec 5.2): "r/Name" and a year turn into filter chips.
 * Only finished words count (followed by a space, or the whole box when
 * `done`), so typing "2021" doesn't jump away mid-word.
 * Returns the filters with the shortcuts added and the words left over.
 * `#tag` follows once tags are built (#11).
 */
export function takeShortcuts(
  typed: string,
  filters: Filters,
  done = false,
): { filters: Filters; rest: string } | null {
  const parts = typed.split(/(\s+)/);
  // The last word is still being typed unless the box is done or ends in a space.
  const lastOpen = !done && !/\s$/.test(typed);
  let next = filters;
  let changed = false;
  const kept: string[] = [];
  parts.forEach((part, i) => {
    const word = part.trim();
    const finished = !(lastOpen && i === parts.length - 1);
    const sub = /^\/?r\/([A-Za-z0-9_]{2,21})$/.exec(word);
    if (finished && sub) {
      const site = `r/${sub[1]}`;
      if (!next.sites.some((s) => s.toLowerCase() === site.toLowerCase())) {
        next = { ...next, sites: [...next.sites, site] };
      }
      changed = true;
      return;
    }
    if (finished && YEAR.test(word)) {
      next = { ...next, date: word };
      changed = true;
      return;
    }
    kept.push(part);
  });
  if (!changed) return null;
  return { filters: next, rest: kept.join("").replace(/\s+/g, " ").trimStart() };
}
