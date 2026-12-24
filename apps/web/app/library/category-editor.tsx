"use client";

import { Inbox, Plus } from "lucide-react";
import { useState } from "react";
import { CategoryLabel } from "@shoebox/ui/shoebox/category-label";
import { Chip } from "@shoebox/ui/shoebox/chip";
import { send } from "./outbox-browser";
import { CategoryPickerDialog } from "./category-picker-dialog";
import { categoryIcon } from "./category-icon";
import type { BookmarkChange } from "./bookmark-changes";
import type { Instant } from "./instant";
import type { LibraryBookmark, LibraryCategory } from "./types";

/**
 * A bookmark's categories on the Details tab, with the shared picker to
 * change them (Issue #10). Closing the picker keeps what was ticked, the same
 * as the save sheet (spec 2.1): there is nothing to confirm. The new
 * categories show at once and the server saves them behind (architecture
 * pattern 14); if it refuses, they go back with a notice.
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

  function start() {
    setPicked(current);
    setOpen(true);
  }

  function finish() {
    setOpen(false);
    const same = picked.length === current.length && picked.every((id) => current.includes(id));
    if (same) return;
    const ids = picked;
    const before = current;
    const chosen = ids.flatMap((id) => {
      const c = categories.find((x) => x.id === id);
      return c ? [{ id: c.id, name: c.name, icon: c.icon }] : [];
    });
    act({
      change: { id: b.id, set: { categories: chosen } },
      run: () =>
        send(`Change the categories of “${b.title}”`, "setBookmarkCategories", b.id, ids, before),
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
        categories={categories}
        picked={picked}
        onPickedChange={setPicked}
        onClose={finish}
      />
    </div>
  );
}
