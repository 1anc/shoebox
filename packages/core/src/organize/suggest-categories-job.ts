/**
 * The suggest_categories job (spec 4.4): after a bookmark's details arrive,
 * asks AI for categories and stores them as pending suggestions for Review.
 * It never adds the bookmark to a category itself (CAT-1). Runs in the
 * background through the owner-scoped helper, never as an admin query.
 */
import type { asOwner } from "@shoebox/db/as-owner";
import type { Json, Row } from "@shoebox/db";
import { AiError, runAi, type AiBudget, type AiSettings } from "../ai";
import { buildTree, flatten } from "../organize";
import {
  suggestCategoriesTask,
  type BookmarkForAi,
  type CategoryForAi,
  type CategoryTaskInput,
} from "./ai-categories";

type OwnerDb = ReturnType<typeof asOwner>;

export type SuggestDeps = {
  settings: AiSettings | null;
  budget: AiBudget;
  fetch?: typeof fetch;
  now?: () => Date;
};

/** Recent category links read for examples and past choices. */
const RECENT_LINKS = 500;
/** When AI isn't set up yet, look again after this long. */
const NOT_CONFIGURED_WAIT_MS = 6 * 60 * 60_000;

type Bookmark = Pick<
  Row<"bookmarks">,
  | "id"
  | "url"
  | "title"
  | "description"
  | "type"
  | "site_name"
  | "note"
  | "saved_via"
  | "deleted_at"
>;
type Link = {
  bookmark_id: string;
  category_id: string;
  added_by: string;
  bookmarks: { title: string } | null;
};

/**
 * Runs the suggestions, then queues the bookmark's AI tags (spec 4.3). Tags
 * come second on purpose: they must not repeat a category name, and a new
 * category the AI has just proposed counts too. While the AI is only waiting
 * (not set up, rate-limited, budget spent) the tags wait with it.
 */
export async function suggestCategoriesJob(
  db: OwnerDb,
  bookmarkId: string,
  deps: SuggestDeps,
): Promise<void> {
  if ((await suggestCategories(db, bookmarkId, deps)) === "waiting") return;
  const next = await db.insert("jobs", { type: "suggest_tags", bookmark_id: bookmarkId });
  if (next.error) console.error(`Couldn't queue suggest_tags: ${next.error.message}`);
}

async function suggestCategories(
  db: OwnerDb,
  bookmarkId: string,
  deps: SuggestDeps,
): Promise<"done" | "waiting"> {
  const now = deps.now ?? (() => new Date());
  const read = await db
    .select(
      "bookmarks",
      "id, url, title, description, type, site_name, note, saved_via, deleted_at",
    )
    .eq("id", bookmarkId)
    .maybeSingle();
  if (read.error) throw new Error(`Couldn't read the bookmark: ${read.error.message}`);
  const bookmark = read.data as Bookmark | null;
  // In Trash or gone: nothing to suggest. Imported bookmarks get grouped
  // suggestions instead, so Review isn't flooded (spec 4.4, CAT-3).
  if (!bookmark || bookmark.deleted_at || bookmark.saved_via === "import") return "done";

  const asked = await db
    .select("ai_suggestions", "id")
    .eq("bookmark_id", bookmarkId)
    .eq("kind", "category")
    .limit(1);
  if (asked.error) throw new Error(`Couldn't read suggestions: ${asked.error.message}`);
  // Already asked once; skipped suggestions don't come back.
  if (asked.data.length) return "done";

  const input = await gatherInput(db, bookmark);

  let result;
  try {
    result = await runAi(suggestCategoriesTask, input, { ...deps, now });
  } catch (err) {
    if (
      await requeueIfWaiting(db, err, { type: "suggest_categories", bookmark_id: bookmarkId }, now)
    )
      return "waiting";
    throw err;
  }

  if (!result.output.length) return "done";
  const rows = result.output.map((s) => ({
    kind: "category" as const,
    bookmark_id: bookmarkId,
    target_category_id: s.kind === "existing" ? s.categoryId : null,
    proposed_name: s.kind === "new" ? s.name : null,
    proposed_parent_id: s.kind === "new" ? s.parentId : null,
    confidence: s.confidence,
    reason: s.reason,
    model: result.model,
  }));
  const saved = await db.insertMany("ai_suggestions", rows);
  // A suggestion made meanwhile by another run is fine to lose.
  if (saved.error && saved.error.code !== "23505") {
    throw new Error(`Couldn't store the suggestions: ${saved.error.message}`);
  }
  return "done";
}

/**
 * When AI isn't set up, is rate-limited or today's budget is spent, that is
 * not a failure: the same job is queued again for later (architecture
 * pattern 1). Returns true when it did that.
 */
export async function requeueIfWaiting(
  db: OwnerDb,
  err: unknown,
  job: {
    type: "suggest_categories" | "suggest_icon" | "suggest_tags";
    bookmark_id?: string;
    payload?: NonNullable<Json>;
  },
  now: () => Date = () => new Date(),
): Promise<boolean> {
  if (
    !(err instanceof AiError) ||
    !["not_configured", "rate_limited", "budget_spent"].includes(err.kind)
  ) {
    return false;
  }
  const runAfter = err.retryAt ?? new Date(now().getTime() + NOT_CONFIGURED_WAIT_MS);
  const again = await db.insert("jobs", { ...job, run_after: runAfter.toISOString() });
  if (again.error) throw new Error(`Couldn't queue the next try: ${again.error.message}`);
  return true;
}

/** Everything the AI is shown (spec 4.4), trimmed by the task itself. */
export async function gatherInput(db: OwnerDb, bookmark: Bookmark): Promise<CategoryTaskInput> {
  const [cats, links, mine] = await Promise.all([
    db.select("categories", "id, name, parent_id, deleted_at").is("deleted_at", null),
    db
      .select("bookmark_categories", "bookmark_id, category_id, added_by, bookmarks(title)")
      .is("deleted_at", null)
      .order("added_at", { ascending: false })
      .limit(RECENT_LINKS),
    db
      .select("bookmark_categories", "category_id")
      .eq("bookmark_id", bookmark.id)
      .is("deleted_at", null),
  ]);
  for (const r of [cats, links, mine])
    if (r.error) throw new Error(`Couldn't read categories: ${r.error.message}`);

  const nodes = flatten(buildTree((cats.data ?? []) as unknown as Row<"categories">[]));
  const pathOf = new Map(nodes.map((n) => [n.category.id, n.path]));
  const examples = new Map<string, string[]>();
  const choices = new Map<string, { title: string; paths: string[] }>();
  for (const link of (links.data ?? []) as unknown as Link[]) {
    const title = link.bookmarks?.title?.trim();
    const path = pathOf.get(link.category_id);
    if (!title || !path || link.bookmark_id === bookmark.id) continue;
    const list = examples.get(link.category_id) ?? [];
    if (list.length < 3) examples.set(link.category_id, [...list, title]);
    if (link.added_by === "user") {
      const choice = choices.get(link.bookmark_id) ?? { title, paths: [] };
      choice.paths.push(path);
      choices.set(link.bookmark_id, choice);
    }
  }

  const categories: CategoryForAi[] = nodes.map((n) => ({
    id: n.category.id,
    path: n.path,
    depth: n.depth,
    examples: examples.get(n.category.id) ?? [],
  }));
  return {
    bookmark: gatherBookmarkForAi(bookmark),
    categories,
    pastChoices: [...choices.values()],
    alreadyIn: ((mine.data ?? []) as unknown as { category_id: string }[]).map(
      (m) => m.category_id,
    ),
  };
}

/** What the AI is shown of one bookmark (spec 4.4), for every AI task about it. */
export function gatherBookmarkForAi(bookmark: Bookmark): BookmarkForAi {
  return {
    url: bookmark.url,
    siteName: bookmark.site_name,
    title: bookmark.title,
    description: bookmark.description,
    type: bookmark.type,
    // Settings › AI › "Include my notes for AI" is on by default (spec 4.4);
    // the switch arrives with the Settings screen (Issue #34).
    note: bookmark.note,
  };
}
