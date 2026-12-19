import type { Row } from "@shoebox/db";
import {
  countFilters,
  noFilters,
  toDatabaseFilters,
  type FilterPlace,
  type Filters,
  type Sort,
} from "@shoebox/core/search/filters";
import { createSupabase } from "@/lib/supabase/server";
import { changedTestLibrary, testTrashed } from "./test-library";
import { sampleFilter, sampleSort } from "./test-filter";
import type {
  CategoryRef,
  LibraryBookmark,
  LibraryCategory,
  LibraryTag,
  PlaceCounts,
  TagRef,
} from "./types";

/** How many bookmarks the list loads for now. Paging comes with the full list (#6). */
const PAGE_SIZE = 200;

type ListedRow = Pick<
  Row<"bookmarks">,
  | "id"
  | "url"
  | "title"
  | "description"
  | "note"
  | "type"
  | "site_name"
  | "saved_at"
  | "saved_via"
  | "processing_state"
  | "is_favorite"
  | "status"
>;

/** A database row as the library screens show it. */
export function toLibraryBookmark(row: ListedRow): LibraryBookmark {
  return {
    id: row.id,
    // Until the background job finds the title, the link stands in.
    title: row.title || row.url.replace(/^https?:\/\/(www\.)?/, ""),
    url: row.url,
    site: row.site_name,
    // The list's icons call "other" a plain link.
    type: row.type === "other" ? "link" : row.type,
    savedAt: row.saved_at,
    savedVia: row.saved_via,
    categories: [],
    tags: [],
    note: row.note || undefined,
    description: row.description || undefined,
    processing: row.processing_state === "pending",
    favorite: row.is_favorite,
    archived: row.status === "archived",
    needsDetails: row.processing_state === "needs_details",
    // Whether a site can be shown inside the app is checked later (sites.can_frame, #7).
    canFrame: false,
  };
}

/**
 * Where the list is: the whole Library, the Inbox, one category, or a quick
 * filter: Favorites or Archive (spec 1b, 2.4, 4.1, 4.5).
 */
export type Place =
  | { kind: "library" }
  | { kind: "inbox" }
  | { kind: "category"; id: string }
  | { kind: "favorites" }
  | { kind: "archive" }
  | { kind: "tag"; id: string };

/** Filters and sort for the list (spec 5.2, 5.3). Without them: newest first. */
export type ListOptions = {
  filters?: Filters;
  sort?: Sort;
  /** Keeps a random order steady until the owner shuffles again. */
  seed?: string;
  /** The time zone dates are counted in ("Today" starts at local midnight). */
  timeZone?: string;
};

/** The place as the filter functions name it. */
export function filterPlace(place: Place): FilterPlace {
  // The database's filter function doesn't know tags yet; a tag's own list
  // is loaded separately (loadLibrary), so this only feeds the filter counts.
  return place.kind === "category"
    ? { category: place.id }
    : place.kind === "tag"
      ? "library"
      : place.kind;
}

const COLUMNS =
  "id, url, title, description, note, type, site_name, saved_at, saved_via, processing_state, is_favorite, status";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A bookmark's tag links with their tags (spec 4.3). */
const TAG_LINKS =
  "bookmark_tags(removed_at, added_by, created_at, tags!tag_id(id, name, deleted_at))";

/**
 * The same columns plus each bookmark's category and tag links, so the list,
 * its category labels and the tags arrive in one request instead of three.
 */
const WITH_LINKS = `${COLUMNS}, bookmark_categories(deleted_at, categories(id, name, icon, deleted_at)), ${TAG_LINKS}`;

type TagLinkRow = {
  removed_at: string | null;
  created_at: string;
  added_by: Row<"bookmark_tags">["added_by"];
  tags: Pick<Row<"tags">, "id" | "name" | "deleted_at"> | null;
};

type LinkedRow = ListedRow & {
  bookmark_categories: {
    deleted_at: string | null;
    categories: Pick<Row<"categories">, "id" | "name" | "icon" | "deleted_at"> | null;
  }[];
  bookmark_tags: TagLinkRow[];
};

/**
 * Live links to live tags, in the order they were added (the owner found
 * A to Z confusing while adding several, 2026-12-19).
 */
function toTagRefs(links: TagLinkRow[]): TagRef[] {
  return [...links]
    .sort((x, y) => x.created_at.localeCompare(y.created_at))
    .flatMap((l) =>
      !l.removed_at && l.tags && !l.tags.deleted_at
        ? [{ id: l.tags.id, name: l.tags.name, ai: l.added_by === "ai" || undefined }]
        : [],
    );
}

/** A row with its links, as the list shows it: only live links to live categories. */
function toLinkedBookmark(row: LinkedRow): LibraryBookmark {
  const refs: CategoryRef[] = [];
  for (const link of row.bookmark_categories) {
    const c = link.categories;
    if (link.deleted_at || !c || c.deleted_at) continue;
    refs.push(categoryRef(c));
  }
  return {
    ...toLibraryBookmark(row),
    categories: refs.sort((x, y) => x.name.localeCompare(y.name)),
    tags: toTagRefs(row.bookmark_tags),
  };
}

/** A category as a bookmark shows it: its name and Lucide icon name. */
function categoryRef(c: { id: string; name: string; icon: string }): CategoryRef {
  return { id: c.id, name: c.name, icon: c.icon || undefined };
}

/**
 * The list (spec 1b): every bookmark except archived and trashed ones,
 * newest first, in the Library, the Inbox or a category (with its
 * subcategories). Without Supabase it is empty, except in the browser tests,
 * which set SHOEBOX_TEST_LIBRARY to get made-up bookmarks.
 */
export async function loadLibrary(
  query = "",
  place: Place = { kind: "library" },
  options: ListOptions = {},
): Promise<LibraryBookmark[]> {
  const list = await loadList(query, place, options);
  return query.trim() ? withMatches(list, query.trim()) : list;
}

/**
 * Adds why each search result matched, when its title doesn't show it
 * (spec 5.1): the field and a snippet with the words marked.
 */
async function withMatches(list: LibraryBookmark[], q: string): Promise<LibraryBookmark[]> {
  if (!list.length) return list;
  const supabase = await createSupabase();
  if (!supabase) return list.map((b) => ({ ...b, match: testMatch(b, q) }));
  const { data, error } = await supabase.rpc("search_snippets", {
    ids: list.map((b) => b.id),
    query: q,
  });
  // The list is still right without snippets, so a failure only leaves them out.
  if (error) return list;
  const found = new Map((data ?? []).map((m) => [m.id, m]));
  return list.map((b) => {
    const m = found.get(b.id);
    return m
      ? { ...b, match: { field: m.field as "note" | "description" | "link", snippet: m.snippet } }
      : b;
  });
}

/** The browser tests' stand-in: a match in the note, around the first hit. */
function testMatch(b: LibraryBookmark, q: string): LibraryBookmark["match"] {
  const word = q.toLowerCase();
  if (b.title.toLowerCase().includes(word)) return undefined;
  for (const [field, text] of [
    ["note", b.note],
    ["description", b.description],
  ] as const) {
    const at = text?.toLowerCase().indexOf(word) ?? -1;
    if (text && at >= 0) {
      const snippet = `${text.slice(0, at)}\uE000${text.slice(at, at + word.length)}\uE001${text.slice(at + word.length)}`;
      return { field, snippet };
    }
  }
  return undefined;
}

async function loadList(
  query: string,
  place: Place,
  options: ListOptions,
): Promise<LibraryBookmark[]> {
  const supabase = await createSupabase();
  const q = query.trim();
  const filters = options.filters ?? noFilters;
  // Best match only means something with search words.
  const sort = options.sort === "best" && !q ? "newest" : (options.sort ?? (q ? "best" : "newest"));
  if (!supabase) {
    let sample = process.env.SHOEBOX_TEST_LIBRARY === "1" ? await testPlace(place) : [];
    sample = sampleSort(sampleFilter(sample, placeFilters(place, filters), testSubtree), sort);
    const word = q.toLowerCase();
    const has = (b: LibraryBookmark) =>
      [b.title, b.description ?? "", b.note ?? ""].some((t) => t.toLowerCase().includes(word));
    return q ? sample.filter(has) : sample;
  }

  // Not a real category id (a mistyped address): nothing to load, and the
  // page shows "not found" because no category has this id.
  if ((place.kind === "category" || place.kind === "tag") && !UUID.test(place.id)) return [];

  if (place.kind === "tag") {
    // Everything with the tag (spec 4.3), newest first; a search keeps to it.
    const tagged = supabase
      .from("bookmarks")
      .select(`${WITH_LINKS}, tagged:bookmark_tags!inner(tag_id, removed_at)`)
      .is("deleted_at", null)
      .eq("status", "active")
      .eq("tagged.tag_id", place.id)
      .is("tagged.removed_at", null)
      .order("saved_at", { ascending: false })
      .limit(PAGE_SIZE);
    const { data, error } = await tagged;
    if (error) throw new Error(`Couldn't load the tag: ${error.message}`);
    const list = data.map((row) => toLinkedBookmark(row as unknown as LinkedRow));
    if (!q) return list;
    const found = await supabase
      .rpc("search_bookmarks", { query: q, max_results: PAGE_SIZE })
      .select("id")
      .in(
        "id",
        list.map((b) => b.id),
      );
    if (found.error) throw new Error(`Couldn't search: ${found.error.message}`);
    const order = found.data.map((b) => b.id);
    return list
      .filter((b) => order.includes(b.id))
      .sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id));
  }

  // With filters or another sort, the database's filter function finds the
  // list (search words included). Without, the lists below stay as they were.
  if (countFilters(filters) > 0 || sort !== (q ? "best" : "newest")) {
    const started = Date.now();
    const { data, error } = await supabase
      .rpc("filter_bookmarks", {
        filters: toDatabaseFilters(filters, filterPlace(place), options.timeZone ?? "UTC"),
        query: q,
        sort,
        seed: options.seed ?? "",
        max_results: PAGE_SIZE,
      })
      .select(WITH_LINKS);
    // Slow lists show up in the server logs (FILT-1 aims at about 300 ms).
    const took = Date.now() - started;
    if (took > 1000)
      console.warn(`Slow list: ${took} ms (sort ${sort}, ${countFilters(filters)} filters)`);
    if (error) throw new Error(`Couldn't filter the library: ${error.message}`);
    return (data ?? []).map((row) => toLinkedBookmark(row as unknown as LinkedRow));
  }

  if (!q) {
    // The bookmarks of the place, newest first. Inbox bookmarks have no
    // categories by definition, so they skip the links.
    const { data, error } =
      place.kind === "inbox"
        ? await supabase
            .from("inbox_bookmarks")
            .select(COLUMNS)
            .order("saved_at", { ascending: false })
            .limit(PAGE_SIZE)
        : place.kind === "category"
          ? await supabase
              .rpc("bookmarks_in_category", { category: place.id, max_results: PAGE_SIZE })
              .select(WITH_LINKS)
          : place.kind === "favorites"
            ? await supabase
                .from("bookmarks")
                .select(WITH_LINKS)
                .is("deleted_at", null)
                .eq("status", "active")
                .eq("is_favorite", true)
                .order("saved_at", { ascending: false })
                .limit(PAGE_SIZE)
            : await supabase
                .from("bookmarks")
                .select(WITH_LINKS)
                .is("deleted_at", null)
                .eq("status", place.kind === "archive" ? "archived" : "active")
                .order("saved_at", { ascending: false })
                .limit(PAGE_SIZE);
    if (error) throw new Error(`Couldn't load the library: ${error.message}`);
    // Inbox rows come without links: their tags are added after.
    if (place.kind === "inbox")
      return withTags((data ?? []).map((r) => toLibraryBookmark(r as ListedRow)));
    return (data ?? []).map((row) => toLinkedBookmark(row as unknown as LinkedRow));
  }

  // Ranked full-text search, limited to the person's own bookmarks by Row
  // Level Security. Archived bookmarks are searched only inside Archive (spec 4.5).
  const search = supabase
    .rpc("search_bookmarks", { query: q, max_results: PAGE_SIZE })
    .eq("status", place.kind === "archive" ? "archived" : "active");
  const { data, error } =
    place.kind === "favorites" ? await search.eq("is_favorite", true) : await search;
  if (error) throw new Error(`Couldn't search: ${error.message}`);
  let found = data;
  if (place.kind === "inbox" || place.kind === "category") {
    // Searching inside the Inbox or a category keeps to it.
    const ids = data.map((b) => b.id);
    const inside =
      place.kind === "inbox"
        ? await supabase.from("inbox_bookmarks").select("id").in("id", ids)
        : await supabase
            .rpc("bookmarks_in_category", { category: place.id, max_results: 10000 })
            .select("id")
            .in("id", ids);
    if (inside.error) throw new Error(`Couldn't search: ${inside.error.message}`);
    const keep = new Set((inside.data ?? []).map((b) => b.id));
    found = data.filter((b) => keep.has(b.id));
  }
  return withTags(await withCategories(found.map(toLibraryBookmark)));
}

/** The test bookmarks of a place, archived ones included (the filters decide). */
export async function testPlace(place: Place): Promise<LibraryBookmark[]> {
  let sample = (await changedTestLibrary()).filter((b) => !b.trashed);
  if (place.kind === "inbox") sample = sample.filter((b) => !b.categories.length);
  if (place.kind === "favorites") sample = sample.filter((b) => b.favorite);
  if (place.kind === "tag") sample = sample.filter((b) => b.tags.some((t) => t.id === place.id));
  if (place.kind === "category") {
    const inside = testSubtree(place.id);
    sample = sample.filter((b) => b.categories.some((c) => c.id && inside.has(c.id)));
  }
  return sample;
}

/** Archive shows only archived bookmarks, whatever the Archived filter says. */
export function placeFilters(place: Place, filters: Filters): Filters {
  return place.kind === "archive" ? { ...filters, archived: true } : filters;
}

/** The test bookmarks in the main list: not archived, not in Trash. */
const live = async () => (await changedTestLibrary()).filter((b) => !b.trashed && !b.archived);

/** Made-up categories for the browser tests, matching the test library. */
export const testCategories: LibraryCategory[] = [
  { id: "food", name: "Food", parent_id: null, icon: "", pinned: false, count: 1 },
  { id: "bread", name: "Bread", parent_id: "food", icon: "croissant", pinned: false, count: 1 },
  { id: "homelab", name: "Homelab", parent_id: null, icon: "server", pinned: false, count: 1 },
  // Pinned and empty: for the Categories page's "Show empty" switch.
  { id: "travel", name: "Travel", parent_id: null, icon: "plane", pinned: true, count: 0 },
];

/** The test categories' ids inside this one, itself included. */
export function testSubtree(id: string): Set<string> {
  const inside = new Set([id]);
  for (const c of testCategories) if (c.parent_id && inside.has(c.parent_id)) inside.add(c.id);
  return inside;
}

/**
 * Every live category, with its bookmark count, and how many bookmarks are
 * in the Library, the Inbox, Favorites and Archive (spec 1b, 2.4, 4.1 and
 * 4.5), for the sidebar.
 */
export async function loadCategories(): Promise<{
  categories: LibraryCategory[];
  counts: Omit<PlaceCounts, "trash">;
}> {
  const supabase = await createSupabase();
  if (!supabase) {
    const on = process.env.SHOEBOX_TEST_LIBRARY === "1";
    return {
      categories: on ? testCategories.filter((c) => !testTrashed.has(c.id)) : [],
      counts: {
        library: on ? (await live()).length : 0,
        inbox: on ? (await live()).filter((b) => !b.categories.length).length : 0,
        favorites: on ? (await live()).filter((b) => b.favorite).length : 0,
        archive: on
          ? (await changedTestLibrary()).filter((b) => !b.trashed && b.archived).length
          : 0,
      },
    };
  }
  const notTrashed = () =>
    supabase.from("bookmarks").select("id", { count: "exact", head: true }).is("deleted_at", null);
  const [cats, counts, inbox, library, favorites, archive] = await Promise.all([
    supabase.from("categories").select("id, name, parent_id, icon, pinned").is("deleted_at", null),
    supabase.rpc("category_counts"),
    supabase.from("inbox_bookmarks").select("id", { count: "exact", head: true }),
    notTrashed().eq("status", "active"),
    notTrashed().eq("status", "active").eq("is_favorite", true),
    notTrashed().eq("status", "archived"),
  ]);
  if (cats.error) throw new Error(`Couldn't load categories: ${cats.error.message}`);
  if (counts.error) throw new Error(`Couldn't count categories: ${counts.error.message}`);
  const n = new Map(counts.data.map((c) => [c.category_id, c.bookmarks]));
  return {
    categories: cats.data.map((c) => ({ ...c, count: n.get(c.id) ?? 0 })),
    counts: {
      library: library.count ?? 0,
      inbox: inbox.count ?? 0,
      favorites: favorites.count ?? 0,
      archive: archive.count ?? 0,
    },
  };
}

/**
 * When each live category was last used (a bookmark put in it, or made), by
 * id, for the Categories page's "Recent" sort (spec 4.1).
 */
export async function loadCategoryLastUsed(): Promise<Record<string, string>> {
  const supabase = await createSupabase();
  if (!supabase) {
    // Test library: the last test category listed was used most recently.
    const start = Date.parse("2026-12-15T12:00:00Z");
    return Object.fromEntries(
      testCategories.map((c, i) => [c.id, new Date(start + i * 3_600_000).toISOString()]),
    );
  }
  const { data, error } = await supabase.rpc("category_last_used");
  if (error) throw new Error(`Couldn't load when categories were used: ${error.message}`);
  return Object.fromEntries(data.map((r) => [r.category_id, r.last_used]));
}

/**
 * One live category's name and the sort it remembers (spec 4.1, 5.3), or
 * null if there is none with this id.
 */
export async function loadCategoryInfo(
  id: string,
): Promise<{ name: string; sort: Sort | null } | null> {
  const supabase = await createSupabase();
  if (!supabase) {
    const c = testCategories.find((c) => c.id === id && !testTrashed.has(id));
    return c ? { name: c.name, sort: null } : null;
  }
  if (!UUID.test(id)) return null;
  const { data, error } = await supabase
    .from("categories")
    .select("name, sort_order")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load the category: ${error.message}`);
  if (!data) return null;
  return { name: data.name, sort: (data.sort_order || null) as Sort | null };
}

/** Adds each bookmark's live categories (its links to categories not in Trash). */
async function withCategories(list: LibraryBookmark[]): Promise<LibraryBookmark[]> {
  const supabase = await createSupabase();
  if (!supabase || !list.length) return list;
  const { data, error } = await supabase
    .from("bookmark_categories")
    .select("bookmark_id, categories!inner(id, name, icon, deleted_at)")
    .in(
      "bookmark_id",
      list.map((b) => b.id),
    )
    .is("deleted_at", null)
    .is("categories.deleted_at", null);
  if (error) throw new Error(`Couldn't load categories: ${error.message}`);
  const byBookmark = new Map<string, CategoryRef[]>();
  for (const link of data) {
    const refs = byBookmark.get(link.bookmark_id) ?? [];
    refs.push(categoryRef(link.categories));
    byBookmark.set(link.bookmark_id, refs);
  }
  return list.map((b) => ({
    ...b,
    categories: (byBookmark.get(b.id) ?? []).sort((x, y) => x.name.localeCompare(y.name)),
  }));
}

/** Adds each bookmark's live tags (spec 4.3). */
async function withTags(list: LibraryBookmark[]): Promise<LibraryBookmark[]> {
  const supabase = await createSupabase();
  if (!supabase || !list.length) return list;
  const { data, error } = await supabase
    .from("bookmark_tags")
    .select("bookmark_id, removed_at, added_by, created_at, tags!tag_id(id, name, deleted_at)")
    .in(
      "bookmark_id",
      list.map((b) => b.id),
    )
    .is("removed_at", null);
  if (error) throw new Error(`Couldn't load tags: ${error.message}`);
  return list.map((b) => ({
    ...b,
    tags: toTagRefs(data.filter((l) => l.bookmark_id === b.id)),
  }));
}

/**
 * Every live tag, A to Z, with how many live bookmarks have it (spec 4.3),
 * for adding tags and for an open tag's title and ⋯ menu.
 */
export async function loadTags(): Promise<LibraryTag[]> {
  const supabase = await createSupabase();
  if (!supabase) {
    if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return [];
    const all = new Map<string, LibraryTag>();
    for (const b of await live())
      for (const t of b.tags) {
        const tag = all.get(t.id) ?? { id: t.id, name: t.name, aliases: [], count: 0 };
        tag.count += 1;
        all.set(t.id, tag);
      }
    return [...all.values()].sort((x, y) => x.name.localeCompare(y.name));
  }
  const [tags, counts] = await Promise.all([
    supabase.from("tags").select("id, name, aliases").is("deleted_at", null),
    supabase.rpc("tag_counts"),
  ]);
  if (tags.error) throw new Error(`Couldn't load tags: ${tags.error.message}`);
  if (counts.error) throw new Error(`Couldn't count tags: ${counts.error.message}`);
  const n = new Map(counts.data.map((c) => [c.tag_id, c.bookmarks]));
  return tags.data
    .map((t) => ({ ...t, count: n.get(t.id) ?? 0 }))
    .sort((x, y) => x.name.localeCompare(y.name));
}

/** One live tag's name, or null if there is none with this id (spec 4.3). */
export async function loadTagName(id: string): Promise<string | null> {
  const supabase = await createSupabase();
  if (!supabase) return (await loadTags()).find((t) => t.id === id)?.name ?? null;
  if (!UUID.test(id)) return null;
  const { data, error } = await supabase
    .from("tags")
    .select("name")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load the tag: ${error.message}`);
  return data?.name ?? null;
}
