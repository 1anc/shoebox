import { TrashView } from "@/app/library/trash-view";
import { loadTrash } from "@/app/library/trash-load";

// Always read fresh: Trash changes with every delete and restore.
export const dynamic = "force-dynamic";

/** Trash (spec 4.5): deleted bookmarks and categories, newest first. */
export default async function TrashPage() {
  return <TrashView items={await loadTrash()} />;
}
