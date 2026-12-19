import type { Row } from "@shoebox/db";
import type { BookmarkType } from "@shoebox/ui/shoebox/type-icon";
import { createSupabase } from "@/lib/supabase/server";

/** One suggestion as Review shows it (spec 4.4). */
export type ReviewSuggestion = {
  id: string;
  /** An existing category, or a "+ new" one. */
  categoryId: string | null;
  newName: string | null;
  newParentId: string | null;
  reason: string;
};

/** A bookmark with its waiting suggestions: one row in Review. */
export type ReviewItem = {
  bookmarkId: string;
  title: string;
  type: BookmarkType;
  suggestions: ReviewSuggestion[];
};

/** An AI icon suggestion for a category (spec 4.2). */
export type IconReviewItem = { id: string; categoryId: string; icon: string; reason: string };

/** How many bookmarks Review loads at once. */
const MAX_SUGGESTIONS = 300;

type SuggestionRow = Pick<
  Row<"ai_suggestions">,
  | "id"
  | "bookmark_id"
  | "target_category_id"
  | "proposed_name"
  | "proposed_parent_id"
  | "reason"
  | "confidence"
> & {
  bookmarks: Pick<Row<"bookmarks">, "title" | "url" | "type" | "deleted_at"> | null;
};

/** Made-up suggestions for the browser tests, which have no database. */
export const testReview: ReviewItem[] = [
  {
    bookmarkId: "levain",
    title: "How to keep a levain alive while travelling",
    type: "article",
    suggestions: [
      {
        id: "s1",
        categoryId: "food",
        newName: null,
        newParentId: null,
        reason: "A food technique",
      },
      {
        id: "s2",
        categoryId: null,
        newName: "Sourdough",
        newParentId: "bread",
        reason: "Several sourdough saves",
      },
    ],
  },
  {
    bookmarkId: "homelab",
    title: "Proxmox on a mini PC",
    type: "article",
    suggestions: [
      {
        id: "s3",
        categoryId: "homelab",
        newName: null,
        newParentId: null,
        reason: "Home server setup",
      },
    ],
  },
];

/** Made-up icon suggestions for the browser tests. */
export const testIconReview: IconReviewItem[] = [
  { id: "i1", categoryId: "food", icon: "utensils", reason: "Cooking and eating" },
];

/** Pending icon suggestions, newest first. */
export async function loadIconReview(): Promise<IconReviewItem[]> {
  const supabase = await createSupabase();
  if (!supabase) return process.env.SHOEBOX_TEST_LIBRARY === "1" ? testIconReview : [];
  const { data, error } = await supabase
    .from("ai_suggestions")
    .select("id, category_id, value, reason")
    .eq("kind", "icon")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(MAX_SUGGESTIONS);
  if (error) throw new Error(`Couldn't load icon suggestions: ${error.message}`);
  return (data ?? []).flatMap((r) =>
    r.category_id && r.value
      ? [{ id: r.id, categoryId: r.category_id, icon: r.value, reason: r.reason }]
      : [],
  );
}

/** Pending category suggestions, grouped by bookmark, newest first. */
export async function loadReview(): Promise<ReviewItem[]> {
  const supabase = await createSupabase();
  if (!supabase) return process.env.SHOEBOX_TEST_LIBRARY === "1" ? testReview : [];
  const { data, error } = await supabase
    .from("ai_suggestions")
    .select(
      "id, bookmark_id, target_category_id, proposed_name, proposed_parent_id, reason, confidence, bookmarks(title, url, type, deleted_at)",
    )
    .eq("kind", "category")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .order("confidence", { ascending: false })
    .limit(MAX_SUGGESTIONS);
  if (error) throw new Error(`Couldn't load Review: ${error.message}`);

  const items = new Map<string, ReviewItem>();
  for (const row of (data ?? []) as unknown as SuggestionRow[]) {
    const b = row.bookmarks;
    // Bookmarks in Trash wait with their suggestions until they come back.
    if (!b || b.deleted_at || !row.bookmark_id) continue;
    const item = items.get(row.bookmark_id) ?? {
      bookmarkId: row.bookmark_id,
      title: b.title || b.url.replace(/^https?:\/\/(www\.)?/, ""),
      type: b.type === "other" ? "link" : b.type,
      suggestions: [],
    };
    item.suggestions.push({
      id: row.id,
      categoryId: row.target_category_id,
      newName: row.proposed_name,
      newParentId: row.proposed_parent_id,
      reason: row.reason,
    });
    items.set(row.bookmark_id, item);
  }
  return [...items.values()];
}

/** How many suggestions wait in Review, for the sidebar's count. */
export async function loadReviewCount(): Promise<number> {
  const supabase = await createSupabase();
  if (!supabase) {
    return process.env.SHOEBOX_TEST_LIBRARY === "1"
      ? testReview.reduce((n, i) => n + i.suggestions.length, 0) + testIconReview.length
      : 0;
  }
  const { count } = await supabase
    .from("ai_suggestions")
    .select("id", { count: "exact", head: true })
    .in("kind", ["category", "icon"])
    .eq("status", "pending");
  return count ?? 0;
}
