"use client";

import { useEffect, useState } from "react";
import type { NewCategoryIdea } from "@shoebox/ui/shoebox/category-picker";
import { skipSuggestions } from "../review/actions";
import { unreachable } from "./instant";
import { whileSaving } from "./saving";
import type { LibraryCategory } from "./types";
import { useUndo } from "./undo";

/**
 * The new categories the AI suggests for a bookmark (spec 4.4), for the
 * picker on the Details tab. Asked for each time the picker opens, because
 * they arrive some seconds after a save and may be decided in Review
 * meanwhile. One whose category exists by now, or whose parent is gone, is
 * left out.
 */
export function useNewCategoryIdeas(
  bookmarkId: string,
  categories: LibraryCategory[],
  open: boolean,
) {
  const say = useUndo();
  const [known, setKnown] = useState<{ bookmarkId: string; ideas: NewCategoryIdea[] } | null>(null);
  // Decided here, so not offered again even if an older answer still has them.
  const [decided, setDecided] = useState<string[]>([]);

  useEffect(() => {
    if (!open) return;
    let stop = false;
    void fetch(`/api/category-ideas/${encodeURIComponent(bookmarkId)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ ideas: NewCategoryIdea[] }>) : null))
      .catch(() => null)
      .then((answer) => {
        if (answer && !stop) setKnown({ bookmarkId, ideas: answer.ideas });
      });
    return () => {
      stop = true;
    };
  }, [bookmarkId, open]);

  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const ideas = (known?.bookmarkId === bookmarkId ? known.ideas : []).filter(
    (idea) =>
      !decided.includes(idea.id) &&
      (idea.parentId === null || categories.some((c) => c.id === idea.parentId)) &&
      !categories.some((c) => c.parent_id === idea.parentId && same(c.name, idea.name)),
  );

  return {
    ideas,
    /** Skips one: it goes at once, and comes back with a notice if the server refuses. */
    async skip(id: string) {
      setDecided((d) => [...d, id]);
      const done = await whileSaving(() => skipSuggestions([id])).catch(() => ({
        ok: false as const,
        error: unreachable,
      }));
      if (done.ok) return;
      setDecided((d) => d.filter((x) => x !== id));
      say({ text: done.error });
    },
    /** These were added to the bookmark, so they are not offered again. */
    settle(ids: string[]) {
      if (ids.length) setDecided((d) => [...d, ...ids]);
    },
  };
}
