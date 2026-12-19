/**
 * The suggest_icon job (spec 4.2): queued by the database when a category is
 * created or renamed. Stores one waiting icon suggestion for Review. It never
 * changes the category's icon itself.
 */
import type { asOwner } from "@shoebox/db/as-owner";
import type { Row } from "@shoebox/db";
import { buildTree, flatten } from "../organize";
import { requeueIfWaiting, type SuggestDeps } from "./suggest-categories-job";
import { runAi } from "../ai";
import { suggestIconTask, type IconChoice } from "./ai-icons";

type OwnerDb = ReturnType<typeof asOwner>;

export type IconJobPayload = { category_id?: string; reason?: string };

export async function suggestIconJob(
  db: OwnerDb,
  payload: IconJobPayload,
  deps: SuggestDeps & { icons: IconChoice[] },
): Promise<void> {
  const categoryId = payload.category_id ?? "";
  const cats = await db
    .select("categories", "id, name, parent_id, icon, deleted_at")
    .is("deleted_at", null);
  if (cats.error) throw new Error(`Couldn't read categories: ${cats.error.message}`);
  const rows = (cats.data ?? []) as unknown as Row<"categories">[];
  const node = flatten(buildTree(rows)).find((n) => n.category.id === categoryId);
  if (!node) return; // In Trash or gone.
  // A new category the owner already gave an icon (Choose icon after Create) needs
  // no suggestion. A renamed one gets one, as its old icon may not fit.
  if (payload.reason === "insert" && node.category.icon) return;

  const links = await db
    .select("bookmark_categories", "bookmark_id, bookmarks(title)")
    .eq("category_id", categoryId)
    .is("deleted_at", null)
    .limit(5);
  if (links.error)
    throw new Error(`Couldn't read the category's bookmarks: ${links.error.message}`);
  const examples = ((links.data ?? []) as unknown as { bookmarks: { title: string } | null }[])
    .map((l) => l.bookmarks?.title?.trim() ?? "")
    .filter(Boolean);

  let result;
  try {
    result = await runAi(suggestIconTask, { path: node.path, examples, icons: deps.icons }, deps);
  } catch (err) {
    if (await requeueIfWaiting(db, err, { type: "suggest_icon", payload }, deps.now)) return;
    throw err;
  }
  if (result.output.icon === node.category.icon) return; // Already has it.

  // A newer suggestion replaces one still waiting (after a rename, say).
  const old = await db
    .update("ai_suggestions", { status: "rejected", decided_at: new Date().toISOString() })
    .eq("category_id", categoryId)
    .eq("kind", "icon")
    .eq("status", "pending");
  if (old.error) throw new Error(`Couldn't replace the old suggestion: ${old.error.message}`);
  const saved = await db.insert("ai_suggestions", {
    kind: "icon",
    category_id: categoryId,
    value: result.output.icon,
    confidence: 1,
    reason: result.output.reason,
    model: result.model,
  });
  if (saved.error && saved.error.code !== "23505") {
    throw new Error(`Couldn't store the icon suggestion: ${saved.error.message}`);
  }
}
