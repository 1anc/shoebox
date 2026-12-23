/**
 * The organize module's category rules (spec 2.4 and 4.1), for screens to use.
 * The database enforces the same rules (supabase/migrations, categories), so
 * these only decide what to offer, never what is allowed.
 */

import { linkPlace } from "./url";

/** Categories nest at most this many levels (spec 4.1). */
export const MAX_DEPTH = 3;

/** The fields these rules need from a category row. */
export type CategoryLike = {
  id: string;
  name: string;
  parent_id: string | null;
  deleted_at?: string | null;
};

export type CategoryNode<C extends CategoryLike> = {
  category: C;
  /** 1 for a top-level category. */
  depth: number;
  /** "Food › Recipes › Bread". */
  path: string;
  children: CategoryNode<C>[];
};

const byName = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

function live<C extends CategoryLike>(categories: C[]): C[] {
  return categories.filter((c) => !c.deleted_at);
}

/**
 * The category tree, A to Z at every level (the sidebar is always A to Z).
 * Categories in Trash, and anything under them, are left out.
 */
export function buildTree<C extends CategoryLike>(categories: C[]): CategoryNode<C>[] {
  const kids = new Map<string | null, C[]>();
  for (const c of live(categories)) {
    const list = kids.get(c.parent_id) ?? [];
    list.push(c);
    kids.set(c.parent_id, list);
  }
  const grow = (parent: string | null, depth: number, prefix: string): CategoryNode<C>[] =>
    (kids.get(parent) ?? [])
      .sort((a, b) => byName.compare(a.name, b.name))
      .map((category) => {
        const path = prefix ? `${prefix} › ${category.name}` : category.name;
        return { category, depth, path, children: grow(category.id, depth + 1, path) };
      });
  return grow(null, 1, "");
}

/** Every node of the tree, parents before their children. */
export function flatten<C extends CategoryLike>(tree: CategoryNode<C>[]): CategoryNode<C>[] {
  return tree.flatMap((node) => [node, ...flatten(node.children)]);
}

/** How many levels a node holds, itself included. */
function levels(node: CategoryNode<CategoryLike>): number {
  return 1 + Math.max(0, ...node.children.map(levels));
}

/**
 * Where "Move to…" may put a category: the top level (null) and every
 * category that isn't the category itself, isn't inside it, and wouldn't make
 * anything deeper than 3 levels (spec 4.1).
 */
export function moveTargets<C extends CategoryLike>(
  categoryId: string,
  categories: C[],
): (CategoryNode<C> | null)[] {
  const all = flatten(buildTree(categories));
  const moving = all.find((n) => n.category.id === categoryId);
  if (!moving) return [];
  const inside = new Set(flatten([moving]).map((n) => n.category.id));
  const height = levels(moving);
  const targets = all.filter(
    (n) =>
      !inside.has(n.category.id) &&
      n.category.id !== moving.category.parent_id &&
      n.depth + height <= MAX_DEPTH,
  );
  return moving.category.parent_id === null ? targets : [null, ...targets];
}

/**
 * Why a name can't be used among these siblings, in plain English, or null
 * when it's fine. Same rules as the database: not empty, at most 100
 * characters, and unique among live siblings ignoring capitals and spaces.
 */
export function nameProblem(
  name: string,
  parentId: string | null,
  categories: CategoryLike[],
  ignoreId?: string,
): string | null {
  const wanted = name.trim();
  if (!wanted) return "Give the category a name.";
  if (wanted.length > 100) return "That name is too long (100 characters at most).";
  const clash = live(categories).some(
    (c) =>
      c.id !== ignoreId &&
      c.parent_id === parentId &&
      c.name.trim().toLowerCase() === wanted.toLowerCase(),
  );
  return clash ? `There's already a category called “${wanted}” here.` : null;
}

/**
 * The picker's search (spec 2.1): categories whose path contains every typed
 * word, names that start with the text first, then A to Z by path.
 */
export function findCategories<C extends CategoryLike>(
  query: string,
  categories: C[],
): CategoryNode<C>[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const text = query.trim().toLowerCase();
  const starts = (n: CategoryNode<C>) => (n.category.name.toLowerCase().startsWith(text) ? 0 : 1);
  return flatten(buildTree(categories))
    .filter((n) => words.every((w) => n.path.toLowerCase().includes(w)))
    .sort((a, b) => starts(a) - starts(b) || byName.compare(a.path, b.path));
}

/** True when a live category has exactly this name, ignoring capitals and spaces. */
export function hasExactName(query: string, categories: CategoryLike[]): boolean {
  const wanted = query.trim().toLowerCase();
  return live(categories).some((c) => c.name.trim().toLowerCase() === wanted);
}

/**
 * The same tree with the categories at every level in another order, such
 * as most used first (the Categories page's sort, spec 4.1). Ties stay A to Z.
 */
export function sortTree<C extends CategoryLike>(
  tree: CategoryNode<C>[],
  compare: (a: C, b: C) => number,
): CategoryNode<C>[] {
  return [...tree]
    .sort(
      (a, b) => compare(a.category, b.category) || byName.compare(a.category.name, b.category.name),
    )
    .map((n) => ({ ...n, children: sortTree(n.children, compare) }));
}

/**
 * The same tree with only the categories `keep` accepts, plus every parent
 * of one, so a kept category never loses its place (the Categories page's
 * "Show empty" switch, spec 4.1).
 */
export function pruneTree<C extends CategoryLike>(
  tree: CategoryNode<C>[],
  keep: (category: C) => boolean,
): CategoryNode<C>[] {
  return tree.flatMap((n) => {
    const children = pruneTree(n.children, keep);
    return keep(n.category) || children.length ? [{ ...n, children }] : [];
  });
}

/** How many categories the picker offers before anything is typed. */
export const GUESSES = 6;
/** How many guesses may come from the page's own site, and then from recent use. */
const FROM_SITE = 3;
const FROM_RECENT = 3;

/** How the owner has used their categories, as the database's category_habits() gives it. */
export type CategoryHabits = {
  /** Last used first. */
  recent: string[];
  /** Most bookmarks first. */
  biggest: string[];
  /** Per site or subreddit (`linkPlace`), its most used categories. */
  sites: Record<string, string[]>;
};

/** Habits read from the database or a stored copy; null when they can't be used. */
export function readHabits(value: unknown): CategoryHabits | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<CategoryHabits>;
  if (!Array.isArray(v.recent) || !Array.isArray(v.biggest)) return null;
  if (!v.sites || typeof v.sites !== "object") return null;
  return { recent: v.recent, biggest: v.biggest, sites: v.sites };
}

/**
 * The categories to offer for a page (spec 2.1): the ones used most for the
 * same site or subreddit, then the last used ones, then the biggest. `ids`
 * are the live categories, biggest first; they fill what's left, so a new
 * library still gets guesses and a category in Trash is never offered.
 */
export function guessCategories(
  link: string,
  habits: CategoryHabits | null,
  ids: string[],
  max = GUESSES,
): string[] {
  const place = linkPlace(link);
  const live = new Set(ids);
  const known = (list: string[] = []) => list.filter((id) => live.has(id));
  const site = place && habits && Object.hasOwn(habits.sites, place) ? habits.sites[place] : [];
  const recent = known(habits?.recent);
  return [
    ...new Set([
      ...known(site).slice(0, FROM_SITE),
      ...recent.slice(0, FROM_RECENT),
      ...known(habits?.biggest),
      ...ids,
    ]),
  ].slice(0, max);
}
