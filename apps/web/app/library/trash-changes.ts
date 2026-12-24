/**
 * What the owner's latest actions do to Trash, shown before the server
 * confirms them (architecture pattern 14, Issue 164).
 * - `by`: this many items go in (1) or come out (-1). A category is one item,
 *   whatever is inside it, like its row on the Trash screen.
 * - `gone`: these rows (rowKey in trash-view.tsx) are being deleted for good.
 *   `items` is how many that is, which for Empty Trash can be more than the
 *   Trash screen lists.
 */
export type TrashChange = { by: number } | { gone: string[]; items: number };

export type TrashNow = {
  /** The number in the Library's ⋯ menu. */
  count: number;
  /** Rows the Trash screen leaves out. */
  gone: string[];
};

export function applyTrashChange(now: TrashNow, change: TrashChange): TrashNow {
  if ("by" in change) return { ...now, count: Math.max(0, now.count + change.by) };
  return {
    count: Math.max(0, now.count - change.items),
    gone: [...now.gone, ...change.gone],
  };
}
