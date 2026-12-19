import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@shoebox/db";
import { repeatSaveCounts } from "@/lib/rediscover/activity";

/**
 * The phone's copy of the saved links (spec 2.1), so sharing a link that is
 * already saved shows "Already saved" at once, even offline, with its
 * categories ticked and its note. The phone checks its shares against this
 * copy itself, so what it shares is never sent here to be checked.
 */

type Db = SupabaseClient<Database>;

/** Supabase hands out at most 1,000 rows per request. */
const PAGE = 1000;

export type PhoneLink = {
  /** The duplicate-spotting form of the link (normalizeLink in @shoebox/core/url). */
  key: string;
  id: string;
  /** The first save, which never changes (SAVE-8). */
  savedAt: string;
  /** How many times it was saved: the first save plus each later one. */
  saves: number;
  categories: string[];
  note: string;
};

async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[] | null> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < PAGE) return rows;
  }
}

/** Every saved link with what the "Already saved" banner shows, or null if it couldn't load. */
export async function phoneLinks(supabase: Db): Promise<PhoneLink[] | null> {
  const [bookmarks, links, counts] = await Promise.all([
    allRows((from, to) =>
      supabase
        .from("bookmarks")
        .select("id, normalized_url, saved_at, note")
        .is("deleted_at", null)
        .neq("normalized_url", "")
        .order("id")
        .range(from, to),
    ),
    allRows((from, to) =>
      supabase
        .from("bookmark_categories")
        .select("bookmark_id, category_id")
        .is("deleted_at", null)
        .order("bookmark_id")
        .order("category_id")
        .range(from, to),
    ),
    repeatSaveCounts(supabase).catch(() => null),
  ]);
  if (!bookmarks || !links || !counts) return null;
  const categories = new Map<string, string[]>();
  for (const l of links) {
    categories.set(l.bookmark_id, [...(categories.get(l.bookmark_id) ?? []), l.category_id]);
  }
  return bookmarks.map((b) => ({
    key: b.normalized_url,
    id: b.id,
    savedAt: b.saved_at,
    saves: 1 + (counts.get(b.id) ?? 0),
    categories: categories.get(b.id) ?? [],
    note: b.note ?? "",
  }));
}

/** A short fingerprint of the list, so the phone downloads it only when it changed. */
export function linksVersion(links: PhoneLink[]): string {
  return createHash("sha256").update(JSON.stringify(links)).digest("base64url").slice(0, 22);
}
