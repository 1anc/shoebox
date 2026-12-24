import { createSupabase } from "@/lib/supabase/server";
import { testCategories } from "./load";
import { changedTestLibrary, testTrashed } from "./test-library";
import type { TrashItem } from "./types";

/** How many items the Trash screen shows for now. */
const LIMIT = 500;

/**
 * What is in Trash (spec 4.5): deleted bookmarks and categories, newest
 * first. A category trashed together with its subcategories is one item,
 * which says how many went with it; restoring or deleting it covers them all.
 */
export async function loadTrash(): Promise<TrashItem[]> {
  const supabase = await createSupabase();
  if (!supabase) {
    if (process.env.SHOEBOX_TEST_LIBRARY !== "1") return [];
    const bookmarks: TrashItem[] = (await changedTestLibrary())
      .filter((b) => b.trashed)
      .map((b) => ({
        kind: "bookmark",
        id: b.id,
        title: b.title,
        type: b.type,
        site: b.site,
        deletedAt: b.trashedAt!,
      }));
    const trashed = await testTrashed();
    const categories: TrashItem[] = testCategories
      .filter((c) => trashed.has(c.id) && !(c.parent_id && trashed.has(c.parent_id)))
      .map((c) => ({
        kind: "category",
        id: c.id,
        title: c.name,
        icon: c.icon,
        subcategories: testCategories.filter((s) => s.parent_id === c.id).length,
        deletedAt: "2026-12-15T00:00:00Z",
      }));
    return [...bookmarks, ...categories];
  }

  const [bookmarks, categories] = await Promise.all([
    supabase
      .from("bookmarks")
      .select("id, title, url, type, site_name, deleted_at")
      .not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false })
      .limit(LIMIT),
    supabase
      .from("categories")
      .select("id, name, icon, parent_id, deleted_at")
      .not("deleted_at", "is", null)
      .limit(LIMIT),
  ]);
  if (bookmarks.error) throw new Error(`Couldn't load Trash: ${bookmarks.error.message}`);
  if (categories.error) throw new Error(`Couldn't load Trash: ${categories.error.message}`);

  // A trashed category is shown on its own unless it went to Trash together
  // with its parent (same time); then it's counted under the parent.
  const byId = new Map(categories.data.map((c) => [c.id, c]));
  const withParent = (c: (typeof categories.data)[number]) => {
    const p = c.parent_id ? byId.get(c.parent_id) : undefined;
    return !!p && p.deleted_at === c.deleted_at;
  };
  const below = (id: string): number =>
    categories.data
      .filter((c) => c.parent_id === id && withParent(c))
      .reduce((n, c) => n + 1 + below(c.id), 0);

  const items: TrashItem[] = [
    ...bookmarks.data.map((b): TrashItem => ({
      kind: "bookmark",
      id: b.id,
      title: b.title || b.url.replace(/^https?:\/\/(www\.)?/, "") || "Untitled note",
      type: b.type === "other" ? "link" : b.type,
      site: b.site_name,
      deletedAt: b.deleted_at!,
    })),
    ...categories.data
      .filter((c) => !withParent(c))
      .map((c): TrashItem => ({
        kind: "category",
        id: c.id,
        title: c.name,
        icon: c.icon,
        subcategories: below(c.id),
        deletedAt: c.deleted_at!,
      })),
  ];
  return items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

/** How many items are in Trash, for the sidebar. */
export async function countTrash(): Promise<number> {
  const supabase = await createSupabase();
  if (!supabase) return process.env.SHOEBOX_TEST_LIBRARY === "1" ? (await loadTrash()).length : 0;
  const [b, c] = await Promise.all([
    supabase
      .from("bookmarks")
      .select("id", { count: "exact", head: true })
      .not("deleted_at", "is", null),
    supabase.from("categories").select("id, parent_id, deleted_at").not("deleted_at", "is", null),
  ]);
  const cats = c.data ?? [];
  const at = new Map(cats.map((x) => [x.id, x.deleted_at]));
  const roots = cats.filter((x) => !(x.parent_id && at.get(x.parent_id) === x.deleted_at));
  return (b.count ?? 0) + roots.length;
}
