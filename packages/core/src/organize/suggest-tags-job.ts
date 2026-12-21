/**
 * The suggest_tags job (spec 4.3): after a bookmark's details arrive, AI adds
 * up to 4 tags without asking. The links are marked added_by = 'ai', so they
 * look slightly different and one tap takes them off. A tag the owner took
 * off stays off (TAG-1), and no bookmark gets more than 4 AI tags (TAG-2).
 * Runs in the background through the owner-scoped helper, never as an admin
 * query.
 */
import type { asOwner } from "@shoebox/db/as-owner";
import type { Row } from "@shoebox/db";
import { runAi } from "../ai";
import { gatherBookmarkForAi, requeueIfWaiting, type SuggestDeps } from "./suggest-categories-job";
import { MAX_AI_TAGS, suggestTagsTask, type TagForAi, type TagPick } from "./ai-tags";

type OwnerDb = ReturnType<typeof asOwner>;

/** Recent tag links read to rank existing tags by use. */
const RECENT_LINKS = 1000;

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
type Link = Pick<Row<"bookmark_tags">, "tag_id" | "added_by" | "removed_at">;
type TagRow = Pick<Row<"tags">, "id" | "name" | "aliases">;

export async function suggestTagsJob(
  db: OwnerDb,
  bookmarkId: string,
  deps: SuggestDeps & { newId?: () => string },
): Promise<void> {
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? (() => crypto.randomUUID());
  const read = await db
    .select(
      "bookmarks",
      "id, url, title, description, type, site_name, note, saved_via, deleted_at",
    )
    .eq("id", bookmarkId)
    .maybeSingle();
  if (read.error) throw new Error(`Couldn't read the bookmark: ${read.error.message}`);
  const bookmark = read.data as Bookmark | null;
  // In Trash or gone: nothing to tag. Imported bookmarks wait until the owner
  // has reviewed the rules on a sample of 100 (spec 4.3).
  if (!bookmark || bookmark.deleted_at || bookmark.saved_via === "import") return;

  const own = await db
    .select("bookmark_tags", "tag_id, added_by, removed_at")
    .eq("bookmark_id", bookmarkId);
  if (own.error) throw new Error(`Couldn't read the bookmark's tags: ${own.error.message}`);
  const links = (own.data ?? []) as unknown as Link[];
  // Asked once: any AI tag, kept or taken off, means this bookmark was tagged
  // already, so re-processing never brings a removed tag back (TAG-1) or
  // adds more than 4 (TAG-2).
  const aiTags = links.filter((l) => l.added_by === "ai").length;
  if (aiTags > 0) return;

  const input = {
    bookmark: gatherBookmarkForAi(bookmark),
    ...(await gatherTags(db)),
    blocked: links.map((l) => l.tag_id),
    slots: MAX_AI_TAGS - aiTags,
  };

  let result;
  try {
    result = await runAi(suggestTagsTask, input, { ...deps, now });
  } catch (err) {
    if (await requeueIfWaiting(db, err, { type: "suggest_tags", bookmark_id: bookmarkId }, now))
      return;
    throw err;
  }

  for (const pick of result.output) {
    const tagId = await tagFor(db, pick, input.tags, newId);
    if (!tagId) continue;
    const added = await db.insert("bookmark_tags", {
      bookmark_id: bookmarkId,
      tag_id: tagId,
      added_by: "ai",
      confidence: pick.confidence,
      model: result.model,
    });
    // The owner added the same tag meanwhile: theirs stays as it is.
    if (added.error && added.error.code !== "23505") {
      throw new Error(`Couldn't add the tag: ${added.error.message}`);
    }
  }
}

/** The owner's live tags with how often each was used lately, and every category name, also proposed ones. */
async function gatherTags(db: OwnerDb): Promise<{ tags: TagForAi[]; categoryNames: string[] }> {
  const [tags, links, cats, proposed] = await Promise.all([
    db.select("tags", "id, name, aliases").is("deleted_at", null),
    db
      .select("bookmark_tags", "tag_id")
      .is("removed_at", null)
      .order("created_at", { ascending: false })
      .limit(RECENT_LINKS),
    db.select("categories", "name").is("deleted_at", null),
    // New categories the AI proposed and the owner hasn't decided on yet
    // count as category names too: "Baking" proposed, so no "baking" tag.
    db.select("ai_suggestions", "proposed_name").eq("kind", "category").eq("status", "pending"),
  ]);
  for (const r of [tags, links, cats, proposed])
    if (r.error) throw new Error(`Couldn't read tags: ${r.error.message}`);
  const count = new Map<string, number>();
  for (const l of (links.data ?? []) as unknown as { tag_id: string }[])
    count.set(l.tag_id, (count.get(l.tag_id) ?? 0) + 1);
  return {
    tags: ((tags.data ?? []) as unknown as TagRow[]).map((t) => ({
      id: t.id,
      name: t.name,
      aliases: t.aliases ?? [],
      count: count.get(t.id) ?? 0,
    })),
    categoryNames: [
      ...((cats.data ?? []) as unknown as { name: string }[]).map((c) => c.name),
      ...((proposed.data ?? []) as unknown as { proposed_name: string | null }[]).flatMap((p) =>
        p.proposed_name ? [p.proposed_name] : [],
      ),
    ],
  };
}

/**
 * The tag to link: an existing one (keeping the AI's other spelling as an
 * alias, spec 4.3), or a new one. Two jobs making the same new tag at once
 * end up with one tag. Returns null if the tag can't be had.
 */
async function tagFor(
  db: OwnerDb,
  pick: TagPick,
  tags: TagForAi[],
  newId: () => string,
): Promise<string | null> {
  if (pick.kind === "existing") {
    const tag = tags.find((t) => t.id === pick.tagId);
    if (tag && pick.variant && !tag.aliases.includes(pick.variant)) {
      tag.aliases = [...tag.aliases, pick.variant];
      const alias = await db.update("tags", { aliases: tag.aliases }).eq("id", tag.id);
      // An alias is a help for typing later, not worth failing the job over.
      if (alias.error) console.error(`Couldn't keep the alias: ${alias.error.message}`);
    }
    return pick.tagId;
  }
  const id = newId();
  const made = await db.insert("tags", { id, name: pick.name });
  if (!made.error) {
    tags.push({ id, name: pick.name, aliases: [], count: 0 });
    return id;
  }
  if (made.error.code !== "23505") throw new Error(`Couldn't make the tag: ${made.error.message}`);
  const same = await db.select("tags", "id, name").is("deleted_at", null);
  if (same.error) throw new Error(`Couldn't read tags: ${same.error.message}`);
  const found = ((same.data ?? []) as unknown as TagRow[]).find(
    (t) => t.name.trim().toLowerCase() === pick.name,
  );
  return found?.id ?? null;
}
