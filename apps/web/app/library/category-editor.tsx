"use client";

import { Inbox, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { CategoryLabel } from "@shoebox/ui/shoebox/category-label";
import { Chip } from "@shoebox/ui/shoebox/chip";
import { markApproved } from "../review/actions";
import { setBookmarkCategories } from "./category-actions";
import { useManage } from "./category-manager";
import { CategoryPickerDialog } from "./category-picker-dialog";
import { categoryIcon } from "./category-icon";
import type { BookmarkChange } from "./bookmark-changes";
import type { Instant } from "./instant";
import type { LibraryBookmark, LibraryCategory } from "./types";
import { useNewCategoryIdeas } from "./use-new-category-ideas";

/**
 * A bookmark's categories on the Details tab, with the shared picker to
 * change them (Issue #10). Closing the picker keeps what was ticked, the same
 * as the save sheet (spec 2.1): there is nothing to confirm. The new
 * categories show at once and the server saves them behind (architecture
 * pattern 14); if it refuses, they go back with a notice.
 *
 * New categories the AI suggested (spec 4.4) are offered in the picker too.
 * Adding one makes the category, like "Create" does; closing the picker with
 * it still ticked approves the suggestion. Taken back before closing, the
 * empty category goes away again and the suggestion keeps waiting.
 */
export function CategoryEditor({
  bookmark: b,
  categories,
  act,
}: {
  bookmark: LibraryBookmark;
  categories: LibraryCategory[];
  act: (action: Instant<BookmarkChange>) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = b.categories.flatMap((c) => (c.id ? [c.id] : []));
  const [picked, setPicked] = useState<string[]>(current);

  const manage = useManage();
  const { ideas, skip } = useNewCategoryIdeas(b.id, categories, open);
  // The ideas added while the picker is open: which category each one made.
  const added = useRef(new Map<string, string>());

  function start() {
    added.current = new Map();
    setPicked(current);
    setOpen(true);
  }

  function finish() {
    setOpen(false);
    // A new category the server refused is gone again: its id must not hold up the rest.
    const chosen = picked.flatMap((id) => categories.find((c) => c.id === id) ?? []);
    const ids = chosen.map((c) => c.id);
    const made: { suggestionId: string; categoryId: string }[] = [];
    for (const [suggestionId, categoryId] of added.current) {
      if (ids.includes(categoryId)) made.push({ suggestionId, categoryId });
      else {
        const unwanted = categories.find((c) => c.id === categoryId);
        const empty = !categories.some((c) => c.parent_id === categoryId);
        if (unwanted && empty) manage.takeBack(unwanted);
      }
    }
    const same = ids.length === current.length && ids.every((id) => current.includes(id));
    if (same) return;
    act({
      change: {
        id: b.id,
        set: { categories: chosen.map((c) => ({ id: c.id, name: c.name, icon: c.icon })) },
      },
      run: async () => {
        const done = await setBookmarkCategories(
          b.id,
          ids,
          made.map((m) => m.categoryId),
        );
        // The bookmark is in the category by now, so a refusal here only
        // leaves the suggestion waiting in Review: nothing to put back.
        if (done.ok && made.length) await markApproved(made).catch(() => null);
        return done;
      },
    });
  }

  return (
    <div className="flex flex-col gap-space-2">
      <div className="flex flex-wrap items-center gap-x-space-3 gap-y-space-2">
        {b.categories.length ? (
          b.categories.map((c) => (
            <CategoryLabel key={c.id ?? c.name} name={c.name} icon={categoryIcon(c.icon)} />
          ))
        ) : (
          <CategoryLabel name="Inbox" icon={Inbox} />
        )}
        <Chip
          label={b.categories.length ? "Change" : "Add a category"}
          icon={Plus}
          onClick={start}
        />
      </div>
      <CategoryPickerDialog
        open={open}
        bookmarkId={b.id}
        title={b.title}
        ideas={ideas}
        onIdeaAdded={(ideaId, categoryId) => added.current.set(ideaId, categoryId)}
        onIdeaSkipped={skip}
        categories={categories}
        picked={picked}
        onPickedChange={setPicked}
        onClose={finish}
      />
    </div>
  );
}
